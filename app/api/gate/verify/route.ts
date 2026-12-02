/**
 * POST /api/gate/verify — verifikasi biometrik di lima titik gate.
 *
 * Menggantikan alur tap NFC (`PATCH /api/tamu` dengan aksi CHECKIN /
 * MASUK_AREA / CHECKOUT). Tamu tidak lagi menempelkan kartu: QR tiket
 * menunjuk siapa yang mengaku, lalu wajah yang membuktikannya.
 *
 * Dua jalur, sesuai desain modul wajah:
 *
 *   JALUR UTAMA — QR tiket ada.
 *     Kandidat dibatasi ke orang-orang pada tiket itu. Untuk tamu perorangan
 *     ini verifikasi 1:1. Untuk rombongan, kandidatnya adalah tamu utama
 *     beserta anggotanya — tetap sekelompok kecil, jadi akurasinya setara 1:1.
 *     Ini penting: satu tiket rombongan dipakai beberapa orang, sehingga
 *     membandingkan terhadap satu embedding saja akan menolak anggota yang sah.
 *
 *   JALUR CADANGAN — QR hilang.
 *     Identifikasi 1:N dengan galeri dibatasi tamu yang reservasinya DISETUJUI
 *     untuk hari ini. Pembatasan itu yang menjaga FPIR tetap rendah.
 *
 * Setiap percobaan ditulis ke GateEvent — berhasil, ditolak, maupun gagal
 * teknis. Dari situ FAR/FRR operasional, p95 latensi, dan porsi manual
 * override bisa dihitung tanpa instrumentasi tambahan.
 */

import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  verifikasiWajah,
  identifikasiWajah,
  bufferKeB64,
  AiServiceError,
  type Berkas,
} from "@/lib/ai-client";
import { ambilGambarDariForm } from "@/lib/storage";
import { bentukTokenValid } from "@/lib/ticket";
import { pastikanBerwenang, responsError, TidakBerwenangError } from "@/lib/auth-guard";
import { cekJendelaTiket } from "@/lib/gate-core";
import type { GateLokasi, StatusAkses } from "@prisma/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Mesin status gate.
 *
 * Menggantikan pencocokan teks `lokasi.includes("Lobby")` yang rapuh. Dengan
 * lima gate, aturan transisi harus eksplisit — kalau tidak, tamu bisa muncul
 * di check-out tanpa pernah tercatat masuk.
 */
const TRANSISI: Record<
  GateLokasi,
  { dari: StatusAkses[]; ke: StatusAkses; label: string }
> = {
  GATE_UTAMA: {
    dari: ["DISETUJUI"],
    ke: "DI_KAWASAN",
    label: "Gate Utama",
  },
  GATE_AREA: {
    dari: ["DI_KAWASAN"],
    ke: "DI_AREA_GEDUNG",
    label: "Gate Area Gedung",
  },
  GATE_LOBBY: {
    dari: ["DI_AREA_GEDUNG"],
    ke: "DI_LOBBY",
    label: "Gate Lobby Gedung",
  },
  CHECK_IN: {
    dari: ["DI_LOBBY"],
    ke: "BERTEMU_KARYAWAN",
    label: "Check-in",
  },
  CHECK_OUT: {
    // Tamu bisa pulang dari titik mana saja — mis. urusan selesai di lobby.
    dari: ["BERTEMU_KARYAWAN", "DI_LOBBY", "DI_AREA_GEDUNG", "DI_KAWASAN"],
    ke: "SELESAI",
    label: "Check-out",
  },
};

const GATE_SAH = new Set<string>(Object.keys(TRANSISI));

/** Jendela anti-scan-ganda: scan kedua di gate yang sama dianggap duplikat. */
const JENDELA_DUPLIKAT_MS = 20_000;

type KandidatWajah = {
  /** "identitas:<id>" supaya bisa dipetakan balik setelah identifikasi. */
  id: string;
  identitasTamuId: number;
  nama: string;
  embeddingB64: string;
  tamuId: number;
};

export async function POST(request: Request) {
  let sesiPetugas;
  try {
    sesiPetugas = await pastikanBerwenang(request, ["PETUGAS", "ADMIN"]);
  } catch (e) {
    return responsError(e);
  }

  const mulai = Date.now();

  // ── 1. Baca masukan ────────────────────────────────────────────────────────
  let gate: GateLokasi;
  let tiketToken: string | null;
  let berkas: Berkas;
  let modeManual: boolean;
  let catatanManual: string | null;

  try {
    const formData = await request.formData();

    const gateMentah = String(formData.get("gate") ?? "").toUpperCase();
    if (!GATE_SAH.has(gateMentah)) {
      return NextResponse.json(
        {
          ok: false,
          message: `Gate "${gateMentah}" tidak dikenal. Pilihan: ${[...GATE_SAH].join(", ")}.`,
        },
        { status: 400 }
      );
    }
    gate = gateMentah as GateLokasi;

    const tokenMentah = formData.get("tiketToken");
    tiketToken = bentukTokenValid(tokenMentah) ? (tokenMentah as string) : null;

    modeManual = String(formData.get("manual") ?? "") === "true";
    catatanManual = String(formData.get("catatan") ?? "").trim() || null;

    // Jalur manual override tidak butuh foto — petugas memeriksa KTP fisik.
    if (modeManual) {
      return await prosesManualOverride({
        gate,
        tiketToken,
        petugas: sesiPetugas.nama,
        catatan: catatanManual,
        mulai,
      });
    }

    const gambar = await ambilGambarDariForm(formData, "wajah");
    if (!gambar) {
      return NextResponse.json(
        { ok: false, message: "Foto wajah tidak ditemukan pada field 'wajah'." },
        { status: 400 }
      );
    }
    berkas = gambar;
  } catch (e) {
    if (e instanceof TidakBerwenangError) return responsError(e);
    return NextResponse.json({ ok: false, message: (e as Error).message }, { status: 400 });
  }

  // ── 2. Tentukan kandidat ───────────────────────────────────────────────────
  let kandidat: KandidatWajah[] = [];
  let tamuTerkait: { id: number; statusAkses: StatusAkses; namaTamu: string } | null = null;
  let metodeDirencanakan: "FACE_1TO1" | "FACE_1TON";

  if (tiketToken) {
    const tamu = await prisma.tamu.findUnique({
      where: { tiketToken },
      select: {
        id: true,
        namaTamu: true,
        statusAkses: true,
        tanggalKunjungan: true,
        waktuCheckOut: true,
        identitasTamu: {
          select: {
            id: true,
            nama: true,
            wajah: { where: { aktif: true }, orderBy: { createdAt: "desc" }, take: 1 },
          },
        },
        anggotaRombongan: {
          select: {
            nama: true,
            identitasTamu: {
              select: {
                id: true,
                nama: true,
                wajah: { where: { aktif: true }, orderBy: { createdAt: "desc" }, take: 1 },
              },
            },
          },
        },
      },
    });

    if (!tamu) {
      return NextResponse.json(
        { ok: false, kode: "TIKET_TIDAK_DIKENAL", message: "QR tiket tidak dikenali." },
        { status: 404 }
      );
    }

    tamuTerkait = { id: tamu.id, statusAkses: tamu.statusAkses, namaTamu: tamu.namaTamu };

    // Jendela berlaku KETAT (Tugas B): 00:00 WIB tanggalKunjungan .. waktuCheckOut.
    // Berlaku di semua gate termasuk CHECK_OUT, tanpa grace. Jalur manual override
    // di atas sudah di-return lebih dulu, jadi diskresi petugas tetap terjaga.
    const jendela = cekJendelaTiket({
      tanggalKunjungan: tamu.tanggalKunjungan,
      waktuCheckOut: tamu.waktuCheckOut,
    });
    if (!jendela.ok) {
      await catatEvent({
        tamuId: tamu.id,
        gate,
        metode: "QR_SAJA",
        hasil: "DITOLAK",
        petugas: sesiPetugas.nama,
        catatan: jendela.kode,
        latencyMs: Date.now() - mulai,
      });
      return NextResponse.json(
        { ok: false, kode: jendela.kode, message: jendela.message },
        { status: jendela.status }
      );
    }

    const daftar: KandidatWajah[] = [];
    if (tamu.identitasTamu?.wajah[0]) {
      daftar.push({
        id: `identitas:${tamu.identitasTamu.id}`,
        identitasTamuId: tamu.identitasTamu.id,
        nama: tamu.identitasTamu.nama || tamu.namaTamu,
        embeddingB64: bufferKeB64(tamu.identitasTamu.wajah[0].embedding),
        tamuId: tamu.id,
      });
    }
    for (const anggota of tamu.anggotaRombongan) {
      const w = anggota.identitasTamu?.wajah[0];
      if (anggota.identitasTamu && w) {
        daftar.push({
          id: `identitas:${anggota.identitasTamu.id}`,
          identitasTamuId: anggota.identitasTamu.id,
          nama: anggota.identitasTamu.nama || anggota.nama,
          embeddingB64: bufferKeB64(w.embedding),
          tamuId: tamu.id,
        });
      }
    }

    if (daftar.length === 0) {
      await catatEvent({
        tamuId: tamu.id,
        gate,
        metode: "QR_SAJA",
        hasil: "DITOLAK",
        petugas: sesiPetugas.nama,
        catatan: "Tidak ada wajah terdaftar pada tiket ini",
        latencyMs: Date.now() - mulai,
      });
      return NextResponse.json(
        {
          ok: false,
          kode: "BELUM_ENROLL",
          message:
            "Tamu ini belum memiliki data wajah terdaftar. Gunakan verifikasi manual oleh petugas.",
        },
        { status: 409 }
      );
    }

    kandidat = daftar;
    metodeDirencanakan = daftar.length === 1 ? "FACE_1TO1" : "FACE_1TON";
  } else {
    // ── Jalur cadangan: QR hilang. Galeri dibatasi reservasi hari ini. ──
    kandidat = await susunGaleriHariIni();
    metodeDirencanakan = "FACE_1TON";

    if (kandidat.length === 0) {
      return NextResponse.json(
        {
          ok: false,
          kode: "GALERI_KOSONG",
          message:
            "Tidak ada tamu dengan reservasi disetujui untuk hari ini. Gunakan verifikasi manual.",
        },
        { status: 404 }
      );
    }
  }

  // ── 3. Panggil model ───────────────────────────────────────────────────────
  let idTerpilih: string | null = null;
  let skor: number | null = null;
  let ambang = 0;
  let margin: number | null = null;
  let modelVersi: string | null = null;
  let cocok = false;

  try {
    if (metodeDirencanakan === "FACE_1TO1") {
      const hasil = await verifikasiWajah({
        berkas,
        embeddingB64: kandidat[0].embeddingB64,
      });
      cocok = hasil.cocok;
      skor = hasil.skor;
      ambang = hasil.ambang;
      modelVersi = hasil.modelVersi;
      idTerpilih = hasil.cocok ? kandidat[0].id : null;
    } else {
      const hasil = await identifikasiWajah({
        berkas,
        galeri: kandidat.map((k) => ({ id: k.id, embeddingB64: k.embeddingB64 })),
      });
      cocok = hasil.cocok;
      skor = hasil.skor;
      ambang = hasil.ambang;
      margin = hasil.margin;
      modelVersi = hasil.modelVersi;
      idTerpilih = hasil.idTerpilih;
    }
  } catch (e) {
    const latencyMs = Date.now() - mulai;

    if (e instanceof AiServiceError && e.perluFallbackManual) {
      // AI service mati atau terlalu lambat. Gate TIDAK boleh berhenti
      // bekerja — petugas diarahkan ke verifikasi manual, dan kejadiannya
      // dicatat sebagai GAGAL_TEKNIS agar terlihat di evaluasi.
      if (tamuTerkait) {
        await catatEvent({
          tamuId: tamuTerkait.id,
          gate,
          metode: metodeDirencanakan,
          hasil: "GAGAL_TEKNIS",
          petugas: sesiPetugas.nama,
          catatan: `${e.kode}: ${e.message}`.slice(0, 500),
          latencyMs,
        });
      }
      return NextResponse.json(
        {
          ok: false,
          kode: "AI_TIDAK_TERSEDIA",
          message:
            "Layanan verifikasi wajah tidak merespons. Lakukan verifikasi manual dengan memeriksa KTP tamu.",
          sarankanManual: true,
        },
        { status: 503 }
      );
    }

    console.error("[gate:verify] error tak terduga:", e);
    return NextResponse.json(
      { ok: false, message: "Terjadi kesalahan saat verifikasi." },
      { status: 500 }
    );
  }

  const latencyMs = Date.now() - mulai;
  const terpilih = idTerpilih ? kandidat.find((k) => k.id === idTerpilih) ?? null : null;

  // ── 4. Wajah tidak cocok ───────────────────────────────────────────────────
  if (!cocok || !terpilih) {
    const tamuIdUntukLog = tamuTerkait?.id ?? null;
    if (tamuIdUntukLog) {
      await catatEvent({
        tamuId: tamuIdUntukLog,
        gate,
        metode: metodeDirencanakan,
        hasil: "DITOLAK",
        skor,
        ambang,
        modelVersi,
        petugas: sesiPetugas.nama,
        catatan: margin !== null ? `margin rank1-rank2 = ${margin.toFixed(4)}` : null,
        latencyMs,
      });
    }

    return NextResponse.json(
      {
        ok: false,
        kode: "WAJAH_TIDAK_COCOK",
        message:
          "Wajah tidak cocok dengan data terdaftar. Mohon ulangi dengan pencahayaan lebih baik, atau lakukan verifikasi manual.",
        skor,
        ambang,
        sarankanManual: true,
      },
      { status: 403 }
    );
  }

  // ── 5. Periksa transisi status ─────────────────────────────────────────────
  const tamu = await prisma.tamu.findUnique({
    where: { id: terpilih.tamuId },
    select: { id: true, namaTamu: true, statusAkses: true, gedungTujuan: true, karyawanDituju: true },
  });
  if (!tamu) {
    return NextResponse.json({ ok: false, message: "Data kunjungan tidak ditemukan." }, { status: 404 });
  }

  const aturan = TRANSISI[gate];

  // Scan ganda di gate yang sama dalam jendela pendek: balas sukses, jangan
  // menulis event baru. Tanpa ini, petugas yang menekan dua kali akan
  // melihat pesan error yang membingungkan.
  if (tamu.statusAkses === aturan.ke) {
    const eventTerakhir = await prisma.gateEvent.findFirst({
      where: { tamuId: tamu.id, gate, hasil: "DITERIMA" },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    });
    if (eventTerakhir && Date.now() - eventTerakhir.createdAt.getTime() < JENDELA_DUPLIKAT_MS) {
      return NextResponse.json({
        ok: true,
        duplikat: true,
        message: `${terpilih.nama} sudah terverifikasi di ${aturan.label}.`,
        nama: terpilih.nama,
        gate,
        statusAkses: tamu.statusAkses,
        skor,
        latencyMs,
      });
    }
  }

  if (!aturan.dari.includes(tamu.statusAkses)) {
    await catatEvent({
      tamuId: tamu.id,
      gate,
      metode: metodeDirencanakan,
      hasil: "DITOLAK",
      skor,
      ambang,
      modelVersi,
      petugas: sesiPetugas.nama,
      catatan: `Transisi tidak sah: status ${tamu.statusAkses} -> ${aturan.ke}`,
      latencyMs,
    });

    const pesan =
      tamu.statusAkses === "MENUNGGU_PERSETUJUAN"
        ? "Kunjungan ini belum disetujui oleh karyawan yang dituju."
        : tamu.statusAkses === "SELESAI"
          ? "Tiket sudah dipakai check-out, tidak berlaku lagi."
          : `Tamu belum melewati gate sebelumnya (status saat ini: ${tamu.statusAkses}).`;

    return NextResponse.json(
      { ok: false, kode: "URUTAN_GATE_SALAH", message: pesan, statusAkses: tamu.statusAkses },
      { status: 409 }
    );
  }

  // ── 6. Terima: perbarui status dan catat ───────────────────────────────────
  await prisma.$transaction(async (tx) => {
    await tx.tamu.update({
      where: { id: tamu.id },
      data: {
        statusAkses: aturan.ke,
        // Kolom lama tetap diisi agar dashboard yang ada tidak pecah.
        statusKunjungan: labelLama(gate),
        status: labelStatusLama(aturan.ke),
        ...(gate === "GATE_UTAMA" ? { aktualCheckIn: new Date() } : {}),
        ...(gate === "CHECK_OUT" ? { aktualCheckOut: new Date(), aksesAktif: "" } : {}),
      },
    });

    await tx.gateEvent.create({
      data: {
        tamuId: tamu.id,
        gate,
        metode: metodeDirencanakan,
        hasil: "DITERIMA",
        skor,
        ambang,
        modelVersi,
        latencyMs,
        petugas: sesiPetugas.nama,
      },
    });

    // Tetap tulis logTracking agar riwayat di dashboard tidak terputus.
    await tx.logTracking.create({
      data: {
        tamuId: tamu.id,
        lokasiTap: aturan.label,
        jenisTap: gate === "CHECK_OUT" ? "OUT / CHECKOUT" : "IN / FACE",
        kartuNfcId: null,
      },
    });
  });

  return NextResponse.json({
    ok: true,
    message: `${terpilih.nama} terverifikasi di ${aturan.label}.`,
    nama: terpilih.nama,
    gate,
    gateLabel: aturan.label,
    statusAkses: aturan.ke,
    tujuan: { gedung: tamu.gedungTujuan, karyawan: tamu.karyawanDituju },
    metode: metodeDirencanakan,
    skor,
    ambang,
    margin,
    latencyMs,
  });
}

// ──────────────────────────────── Pembantu ───────────────────────────────────

/**
 * Manual override: petugas meloloskan tamu setelah memeriksa KTP fisik.
 *
 * Alasan WAJIB diisi. Tanpa itu, jalur ini akan menjadi pintu belakang yang
 * dipakai setiap kali verifikasi wajah terasa lambat, dan angka akurasi
 * biometrik di Bab IV jadi tidak bermakna.
 */
async function prosesManualOverride(args: {
  gate: GateLokasi;
  tiketToken: string | null;
  petugas: string;
  catatan: string | null;
  mulai: number;
}): Promise<NextResponse> {
  const { gate, tiketToken, petugas, catatan, mulai } = args;

  if (!catatan || catatan.length < 10) {
    return NextResponse.json(
      {
        ok: false,
        message:
          "Verifikasi manual wajib disertai alasan minimal 10 karakter (mis. \"QR hilang, identitas dicek via KTP fisik\").",
      },
      { status: 400 }
    );
  }
  if (!tiketToken) {
    return NextResponse.json(
      { ok: false, message: "Verifikasi manual tetap memerlukan QR tiket untuk menentukan kunjungan." },
      { status: 400 }
    );
  }

  const tamu = await prisma.tamu.findUnique({
    where: { tiketToken },
    select: { id: true, namaTamu: true, statusAkses: true },
  });
  if (!tamu) {
    return NextResponse.json({ ok: false, message: "QR tiket tidak dikenali." }, { status: 404 });
  }

  const aturan = TRANSISI[gate];
  if (!aturan.dari.includes(tamu.statusAkses)) {
    return NextResponse.json(
      {
        ok: false,
        kode: "URUTAN_GATE_SALAH",
        message: `Status tamu saat ini ${tamu.statusAkses}, tidak bisa masuk ${aturan.label}.`,
      },
      { status: 409 }
    );
  }

  await prisma.$transaction(async (tx) => {
    await tx.tamu.update({
      where: { id: tamu.id },
      data: {
        statusAkses: aturan.ke,
        statusKunjungan: labelLama(gate),
        status: labelStatusLama(aturan.ke),
        ...(gate === "GATE_UTAMA" ? { aktualCheckIn: new Date() } : {}),
        ...(gate === "CHECK_OUT" ? { aktualCheckOut: new Date(), aksesAktif: "" } : {}),
      },
    });
    await tx.gateEvent.create({
      data: {
        tamuId: tamu.id,
        gate,
        metode: "MANUAL",
        hasil: "MANUAL_OVERRIDE",
        petugas,
        catatan,
        latencyMs: Date.now() - mulai,
      },
    });
    await tx.logTracking.create({
      data: {
        tamuId: tamu.id,
        lokasiTap: `${aturan.label} (manual)`,
        jenisTap: gate === "CHECK_OUT" ? "OUT / MANUAL" : "IN / MANUAL",
        kartuNfcId: null,
      },
    });
  });

  return NextResponse.json({
    ok: true,
    manual: true,
    message: `${tamu.namaTamu} diloloskan manual di ${aturan.label}.`,
    nama: tamu.namaTamu,
    gate,
    statusAkses: aturan.ke,
  });
}

/**
 * Galeri untuk identifikasi 1:N — hanya tamu yang reservasinya DISETUJUI atau
 * sedang berada di dalam kawasan hari ini.
 *
 * Pembatasan ini bukan optimasi kecepatan, tapi pengendali akurasi: galeri
 * 1:N yang berisi seluruh riwayat tamu akan menaikkan peluang salah kenal
 * (FPIR) secara signifikan.
 */
async function susunGaleriHariIni(): Promise<KandidatWajah[]> {
  const awalHari = new Date();
  awalHari.setHours(0, 0, 0, 0);
  const akhirHari = new Date(awalHari);
  akhirHari.setDate(akhirHari.getDate() + 1);

  const daftarTamu = await prisma.tamu.findMany({
    where: {
      tanggalKunjungan: { gte: awalHari, lt: akhirHari },
      statusAkses: {
        in: ["DISETUJUI", "DI_KAWASAN", "DI_AREA_GEDUNG", "DI_LOBBY", "BERTEMU_KARYAWAN"],
      },
    },
    select: {
      id: true,
      namaTamu: true,
      identitasTamu: {
        select: {
          id: true,
          nama: true,
          wajah: { where: { aktif: true }, orderBy: { createdAt: "desc" }, take: 1 },
        },
      },
      anggotaRombongan: {
        select: {
          nama: true,
          identitasTamu: {
            select: {
              id: true,
              nama: true,
              wajah: { where: { aktif: true }, orderBy: { createdAt: "desc" }, take: 1 },
            },
          },
        },
      },
    },
  });

  const galeri: KandidatWajah[] = [];
  const sudahAda = new Set<number>();

  for (const t of daftarTamu) {
    const w = t.identitasTamu?.wajah[0];
    if (t.identitasTamu && w && !sudahAda.has(t.identitasTamu.id)) {
      sudahAda.add(t.identitasTamu.id);
      galeri.push({
        id: `identitas:${t.identitasTamu.id}`,
        identitasTamuId: t.identitasTamu.id,
        nama: t.identitasTamu.nama || t.namaTamu,
        embeddingB64: bufferKeB64(w.embedding),
        tamuId: t.id,
      });
    }
    for (const a of t.anggotaRombongan) {
      const wa = a.identitasTamu?.wajah[0];
      if (a.identitasTamu && wa && !sudahAda.has(a.identitasTamu.id)) {
        sudahAda.add(a.identitasTamu.id);
        galeri.push({
          id: `identitas:${a.identitasTamu.id}`,
          identitasTamuId: a.identitasTamu.id,
          nama: a.identitasTamu.nama || a.nama,
          embeddingB64: bufferKeB64(wa.embedding),
          tamuId: t.id,
        });
      }
    }
  }

  return galeri;
}

async function catatEvent(args: {
  tamuId: number;
  gate: GateLokasi;
  metode: "FACE_1TO1" | "FACE_1TON" | "QR_SAJA" | "MANUAL" | "NFC";
  hasil: "DITERIMA" | "DITOLAK" | "MANUAL_OVERRIDE" | "GAGAL_TEKNIS";
  skor?: number | null;
  ambang?: number | null;
  modelVersi?: string | null;
  petugas?: string | null;
  catatan?: string | null;
  latencyMs?: number | null;
}): Promise<void> {
  try {
    await prisma.gateEvent.create({
      data: {
        tamuId: args.tamuId,
        gate: args.gate,
        metode: args.metode,
        hasil: args.hasil,
        skor: args.skor ?? null,
        ambang: args.ambang ?? null,
        modelVersi: args.modelVersi ?? null,
        petugas: args.petugas ?? null,
        catatan: args.catatan ?? null,
        latencyMs: args.latencyMs ?? null,
      },
    });
  } catch (e) {
    // Gagal mencatat audit tidak boleh menggagalkan respons ke petugas.
    console.error("[gate:verify] gagal menulis GateEvent:", e);
  }
}

function tanggalSama(a: Date | null, b: Date): boolean {
  if (!a) return false;
  const fmt = (d: Date) =>
    d.toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }); // YYYY-MM-DD
  return fmt(a) === fmt(b);
}

/** Pemetaan ke kolom teks lama, supaya dashboard yang ada tidak perlu diubah. */
function labelLama(gate: GateLokasi): string {
  switch (gate) {
    case "GATE_UTAMA":
      return "Check-in";
    case "GATE_AREA":
      return "Check-in Area";
    case "GATE_LOBBY":
      return "Di Lobby";
    case "CHECK_IN":
      return "Bertemu Karyawan";
    case "CHECK_OUT":
      return "Check-out";
    default:
      return String(gate);
  }
}

function labelStatusLama(status: StatusAkses): string {
  switch (status) {
    case "DI_KAWASAN":
      return "Aktif di Area";
    case "DI_AREA_GEDUNG":
      return "Di Dalam Gedung/Area";
    case "DI_LOBBY":
      return "Di Lobby";
    case "BERTEMU_KARYAWAN":
      return "Bertemu Karyawan";
    case "SELESAI":
      return "Selesai Kunjungan";
    default:
      return String(status);
  }
}

/**
 * GET /api/gate/verify?tiketToken=...
 * Pratinjau tiket untuk layar petugas SEBELUM kamera diaktifkan: siapa yang
 * datang, mau ke mana, dan gate apa yang seharusnya berikutnya.
 */
export async function GET(request: Request) {
  try {
    await pastikanBerwenang(request, ["PETUGAS", "ADMIN"]);

    const { searchParams } = new URL(request.url);
    const token = searchParams.get("tiketToken");
    if (!bentukTokenValid(token)) {
      return NextResponse.json({ ok: false, message: "Token tiket tidak valid." }, { status: 400 });
    }

    const tamu = await prisma.tamu.findUnique({
      where: { tiketToken: token as string },
      select: {
        id: true,
        kodeKunjungan: true,
        namaTamu: true,
        asalInstansi: true,
        gedungTujuan: true,
        karyawanDituju: true,
        tujuanKunjungan: true,
        tanggalKunjungan: true,
        waktuCheckIn: true,
        statusAkses: true,
        anggotaRombongan: { select: { nama: true } },
      },
    });

    if (!tamu) {
      return NextResponse.json({ ok: false, message: "Tiket tidak dikenali." }, { status: 404 });
    }

    const gateBerikutnya = (Object.keys(TRANSISI) as GateLokasi[]).find((g) =>
      TRANSISI[g].dari.includes(tamu.statusAkses)
    );

    return NextResponse.json({
      ok: true,
      data: {
        ...tamu,
        jumlahOrang: 1 + tamu.anggotaRombongan.length,
        berlakuHariIni: tanggalSama(tamu.tanggalKunjungan, new Date()),
        gateBerikutnya: gateBerikutnya ?? null,
        gateBerikutnyaLabel: gateBerikutnya ? TRANSISI[gateBerikutnya].label : null,
      },
    });
  } catch (e) {
    return responsError(e);
  }
}
