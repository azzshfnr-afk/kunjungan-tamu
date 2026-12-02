/**
 * Inti logika gate yang dipakai bersama oleh:
 *   - POST /api/gate/verify          (alur satu-layar / fallback)
 *   - POST /api/gate/verify-pending  (kiosk tamu, dua-layar — verifikasi saja)
 *   - GET  /api/gate/pending         (panel petugas — daftar menunggu)
 *   - POST /api/gate/grant           (panel petugas — beri akses / tolak)
 *
 * Dulu semua ini hidup di dalam verify/route.ts. Dipindah ke sini supaya
 * mesin lima-gate, pembatasan galeri, dan pencatatan audit TIDAK terduplikasi
 * saat alur dua-layar dibangun — satu sumber kebenaran untuk transisi status.
 */

import { prisma } from "@/lib/prisma";
import { bufferKeB64 } from "@/lib/ai-client";
import type { GateLokasi, StatusAkses } from "@prisma/client";

/**
 * Mesin status gate. Transisi eksplisit: tamu tidak bisa muncul di check-out
 * tanpa pernah tercatat masuk, dan tiap gate hanya bisa dilewati sekali sesuai
 * urutan (inilah "sekali-pakai" yang diandalkan Tugas B).
 */
export const TRANSISI: Record<
  GateLokasi,
  { dari: StatusAkses[]; ke: StatusAkses; label: string }
> = {
  GATE_UTAMA: { dari: ["DISETUJUI"], ke: "DI_KAWASAN", label: "Gate Utama" },
  GATE_AREA: { dari: ["DI_KAWASAN"], ke: "DI_AREA_GEDUNG", label: "Gate Area Gedung" },
  GATE_LOBBY: { dari: ["DI_AREA_GEDUNG"], ke: "DI_LOBBY", label: "Gate Lobby Gedung" },
  CHECK_IN: { dari: ["DI_LOBBY"], ke: "BERTEMU_KARYAWAN", label: "Check-in" },
  CHECK_OUT: {
    // Tamu bisa pulang dari titik mana saja — mis. urusan selesai di lobby.
    dari: ["BERTEMU_KARYAWAN", "DI_LOBBY", "DI_AREA_GEDUNG", "DI_KAWASAN"],
    ke: "SELESAI",
    label: "Check-out",
  },
};

export const GATE_SAH = new Set<string>(Object.keys(TRANSISI));

/** Jendela anti-scan-ganda: scan kedua di gate yang sama dianggap duplikat. */
export const JENDELA_DUPLIKAT_MS = 20_000;

export type KandidatWajah = {
  /** "identitas:<id>" supaya bisa dipetakan balik setelah identifikasi. */
  id: string;
  identitasTamuId: number;
  nama: string;
  embeddingB64: string;
  tamuId: number;
  /** Penanda peserta: ketua (Tamu) atau anggota rombongan tertentu. */
  jenis: "ketua" | "anggota";
  /** null bila ketua; id AnggotaRombongan bila anggota. */
  anggotaRombonganId: number | null;
};

export type MetodeGate = "FACE_1TO1" | "FACE_1TON" | "QR_SAJA" | "MANUAL" | "NFC";
export type HasilGate = "DITERIMA" | "DITOLAK" | "MANUAL_OVERRIDE" | "GAGAL_TEKNIS";

// ─────────────────────────── Jendela waktu tiket (Tugas B) ───────────────────

export type HasilJendela =
  | { ok: true }
  | { ok: false; kode: "TIKET_BELUM_BERLAKU" | "TIKET_KEDALUWARSA"; message: string; status: number };

/** Format Date → "DD Bulan YYYY" zona Asia/Jakarta. */
function formatTanggalWib(d: Date): string {
  return d.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  });
}

/** Awal hari (00:00 Asia/Jakarta) dari sebuah tanggal. */
function awalHariWib(d: Date): Date {
  const ymd = d.toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }); // YYYY-MM-DD
  return new Date(`${ymd}T00:00:00+07:00`);
}

/**
 * Jendela berlaku KETAT (Tugas B):
 *   mulai = 00:00 Asia/Jakarta pada tanggalKunjungan
 *   akhir = waktuCheckOut (jam check-out yang diinput tamu saat registrasi)
 *
 * now < mulai        → "belum berlaku"
 * now > waktuCheckOut → "kedaluwarsa" (berlaku di SEMUA gate termasuk CHECK_OUT,
 *                        tanpa grace). Perpanjangan dilakukan karyawan (Tugas C),
 *                        yang menggeser waktuCheckOut sehingga jendela ini ikut
 *                        memanjang otomatis tanpa menerbitkan tiket baru.
 *
 * Catatan: pengecualian untuk override manual petugas diputuskan DI PEMANGGIL
 * (jalur manual tidak memanggil fungsi ini).
 */
export function cekJendelaTiket(args: {
  tanggalKunjungan: Date | null;
  waktuCheckOut: Date | null;
  now?: Date;
}): HasilJendela {
  const now = args.now ?? new Date();

  if (args.tanggalKunjungan) {
    const mulai = awalHariWib(args.tanggalKunjungan);
    if (now.getTime() < mulai.getTime()) {
      return {
        ok: false,
        kode: "TIKET_BELUM_BERLAKU",
        status: 409,
        message: `Tiket belum berlaku (kunjungan dijadwalkan ${formatTanggalWib(args.tanggalKunjungan)}).`,
      };
    }
  }

  if (args.waktuCheckOut && now.getTime() > args.waktuCheckOut.getTime()) {
    return {
      ok: false,
      kode: "TIKET_KEDALUWARSA",
      status: 409,
      message:
        "Tiket kedaluwarsa, melewati jam check-out yang dipilih. Hubungi karyawan tujuan untuk perpanjangan.",
    };
  }

  return { ok: true };
}

// ─────────────────────────── Kandidat & galeri wajah ─────────────────────────

/** Bentuk relasi minimal yang dibutuhkan untuk menyusun kandidat wajah. */
type TamuDenganWajah = {
  id: number;
  namaTamu: string;
  identitasTamu: {
    id: number;
    nama: string;
    wajah: { embedding: Buffer | Uint8Array }[];
  } | null;
  anggotaRombongan: {
    id: number;
    nama: string;
    identitasTamu: {
      id: number;
      nama: string;
      wajah: { embedding: Buffer | Uint8Array }[];
    } | null;
  }[];
};

/** Select Prisma standar untuk relasi wajah aktif terbaru. */
export const SELECT_WAJAH_KANDIDAT = {
  id: true,
  namaTamu: true,
  identitasTamu: {
    select: {
      id: true,
      nama: true,
      wajah: { where: { aktif: true }, orderBy: { createdAt: "desc" as const }, take: 1 },
    },
  },
  anggotaRombongan: {
    select: {
      id: true,
      nama: true,
      identitasTamu: {
        select: {
          id: true,
          nama: true,
          wajah: { where: { aktif: true }, orderBy: { createdAt: "desc" as const }, take: 1 },
        },
      },
    },
  },
} as const;

/**
 * Susun daftar kandidat (tamu utama + anggota) dari satu baris kunjungan.
 *
 * DEDUP per `identitasTamuId`: satu entri per identitas (ketua didahulukan).
 * Duplikat identitas yang sama tidak boleh ikut masuk galeri karena akan
 * menekan margin 1:N secara artifisial. Embedding kosong juga dilewati.
 */
export function bangunKandidatDariTamu(tamu: TamuDenganWajah): KandidatWajah[] {
  const daftar: KandidatWajah[] = [];
  const sudahAda = new Set<number>();

  const w = tamu.identitasTamu?.wajah[0];
  const embKetua = w?.embedding as Buffer | null | undefined;
  if (tamu.identitasTamu && embKetua && embKetua.length > 0) {
    sudahAda.add(tamu.identitasTamu.id);
    daftar.push({
      id: `identitas:${tamu.identitasTamu.id}`,
      identitasTamuId: tamu.identitasTamu.id,
      nama: tamu.identitasTamu.nama || tamu.namaTamu,
      embeddingB64: bufferKeB64(embKetua),
      tamuId: tamu.id,
      jenis: "ketua",
      anggotaRombonganId: null,
    });
  }

  for (const anggota of tamu.anggotaRombongan) {
    const wa = anggota.identitasTamu?.wajah[0];
    const embA = wa?.embedding as Buffer | null | undefined;
    if (
      anggota.identitasTamu &&
      embA &&
      embA.length > 0 &&
      !sudahAda.has(anggota.identitasTamu.id)
    ) {
      sudahAda.add(anggota.identitasTamu.id);
      daftar.push({
        id: `identitas:${anggota.identitasTamu.id}`,
        identitasTamuId: anggota.identitasTamu.id,
        nama: anggota.identitasTamu.nama || anggota.nama,
        embeddingB64: bufferKeB64(embA),
        tamuId: tamu.id,
        jenis: "anggota",
        anggotaRombonganId: anggota.id,
      });
    }
  }
  return daftar;
}

/** Hasil resolusi satu tiketToken ke pemiliknya (ketua ATAU anggota). */
export type PesertaTiket = {
  /** id Tamu induk (dipakai untuk GatePending/GateEvent/LogTracking). */
  tamuId: number;
  /** nama Tamu induk — untuk kolom GatePending.namaTamu. */
  namaTamu: string;
  /** Jendela waktu memakai jadwal Tamu induk (rombongan berbagi jadwal). */
  tanggalKunjungan: Date | null;
  waktuCheckOut: Date;
  /** Status milik PEMILIK token (ketua → Tamu, anggota → baris anggota). */
  statusPeserta: StatusAkses;
  /** null = ketua; id AnggotaRombongan bila anggota. */
  anggotaRombonganId: number | null;
  /** Kandidat wajah 1:1 pemilik token; null bila belum enroll. */
  kandidat: KandidatWajah | null;
};

/**
 * Resolusi satu `tiketToken` ke pemiliknya.
 *
 * Desain baru: tiap peserta (ketua maupun anggota) punya tiketToken SENDIRI,
 * jadi satu QR = satu orang. Verifikasi menjadi 1:1 terhadap identitas pemilik
 * token — tidak perlu galeri 1:N dalam tiket lagi. Urutan lookup deterministik:
 * Tamu (ketua) dulu, lalu AnggotaRombongan.
 */
export async function ambilPesertaDariTiket(tiketToken: string): Promise<PesertaTiket | null> {
  const selWajah = {
    id: true,
    nama: true,
    wajah: { where: { aktif: true }, orderBy: { createdAt: "desc" as const }, take: 1 },
  } as const;

  const bangunKandidat = (
    identitas: { id: number; nama: string | null; wajah: { embedding: unknown }[] } | null,
    namaCadangan: string,
    tamuId: number,
    jenis: "ketua" | "anggota",
    anggotaRombonganId: number | null
  ): KandidatWajah | null => {
    if (!identitas) return null;
    const emb = identitas.wajah[0]?.embedding as Buffer | null | undefined;
    if (!emb || emb.length === 0) return null;
    return {
      id: `identitas:${identitas.id}`,
      identitasTamuId: identitas.id,
      nama: identitas.nama || namaCadangan,
      embeddingB64: bufferKeB64(emb),
      tamuId,
      jenis,
      anggotaRombonganId,
    };
  };

  // 1) Ketua (Tamu)
  const tamu = await prisma.tamu.findUnique({
    where: { tiketToken },
    select: {
      id: true,
      namaTamu: true,
      statusAkses: true,
      tanggalKunjungan: true,
      waktuCheckOut: true,
      identitasTamu: { select: selWajah },
    },
  });
  if (tamu) {
    return {
      tamuId: tamu.id,
      namaTamu: tamu.namaTamu,
      tanggalKunjungan: tamu.tanggalKunjungan,
      waktuCheckOut: tamu.waktuCheckOut,
      statusPeserta: tamu.statusAkses,
      anggotaRombonganId: null,
      kandidat: bangunKandidat(tamu.identitasTamu, tamu.namaTamu, tamu.id, "ketua", null),
    };
  }

  // 2) Anggota (AnggotaRombongan)
  const anggota = await prisma.anggotaRombongan.findUnique({
    where: { tiketToken },
    select: {
      id: true,
      nama: true,
      statusAkses: true,
      identitasTamu: { select: selWajah },
      tamu: {
        select: { id: true, namaTamu: true, tanggalKunjungan: true, waktuCheckOut: true },
      },
    },
  });
  if (anggota) {
    return {
      tamuId: anggota.tamu.id,
      namaTamu: anggota.tamu.namaTamu,
      tanggalKunjungan: anggota.tamu.tanggalKunjungan,
      waktuCheckOut: anggota.tamu.waktuCheckOut,
      statusPeserta: anggota.statusAkses,
      anggotaRombonganId: anggota.id,
      kandidat: bangunKandidat(anggota.identitasTamu, anggota.nama, anggota.tamu.id, "anggota", anggota.id),
    };
  }

  return null;
}

/**
 * Galeri untuk identifikasi 1:N — hanya tamu yang reservasinya DISETUJUI atau
 * sedang berada di dalam kawasan hari ini. Pembatasan ini pengendali akurasi
 * (FPIR), bukan optimasi kecepatan.
 */
export async function susunGaleriHariIni(): Promise<KandidatWajah[]> {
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
    select: SELECT_WAJAH_KANDIDAT,
  });

  const galeri: KandidatWajah[] = [];
  const sudahAda = new Set<number>();
  for (const t of daftarTamu) {
    for (const k of bangunKandidatDariTamu(t as TamuDenganWajah)) {
      if (!sudahAda.has(k.identitasTamuId)) {
        sudahAda.add(k.identitasTamuId);
        galeri.push(k);
      }
    }
  }
  return galeri;
}

// ─────────────────────────────── Audit & label ───────────────────────────────

export async function catatEvent(args: {
  tamuId: number;
  /** null = ketua (Tamu); terisi = anggota rombongan tertentu. */
  anggotaRombonganId?: number | null;
  gate: GateLokasi;
  metode: MetodeGate;
  hasil: HasilGate;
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
        anggotaRombonganId: args.anggotaRombonganId ?? null,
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
    console.error("[gate-core] gagal menulis GateEvent:", e);
  }
}

export function tanggalSama(a: Date | null, b: Date): boolean {
  if (!a) return false;
  const fmt = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
  return fmt(a) === fmt(b);
}

/** Pemetaan ke kolom teks lama, supaya dashboard yang ada tidak perlu diubah. */
export function labelLama(gate: GateLokasi): string {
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

export function labelStatusLama(status: StatusAkses): string {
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

/** Transisi berikutnya yang sah dari status saat ini (untuk pratinjau panel). */
export function gateBerikutnyaDari(status: StatusAkses): GateLokasi | null {
  return (
    (Object.keys(TRANSISI) as GateLokasi[]).find((g) => TRANSISI[g].dari.includes(status)) ?? null
  );
}
