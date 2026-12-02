/**
 * /api/tamu — registrasi kunjungan tamu.
 *
 * Menggantikan route lama. Kontrak dengan frontend dipertahankan
 * (`{ ok, data: { id } }`), dengan tambahan `kodeKunjungan` dan `tiketToken`
 * supaya QR yang dirender di layar sukses memakai token acak, bukan
 * "PKC-0001" yang berurutan.
 *
 * Perubahan utama dibanding versi lama:
 *
 *  1. Identitas orang dipisah dari kunjungan (IdentitasTamu). Inilah yang
 *     membuat "tamu terdaftar tidak perlu enrollment biometrik ulang" bisa
 *     dijalankan — embedding menempel pada orang, bukan pada baris kunjungan
 *     yang dibuat baru setiap kali tamu datang.
 *  2. Foto KTP disimpan di luar /public dan hanya bisa dibaca lewat
 *     /api/berkas/... yang memeriksa sesi petugas.
 *  3. Validasi sungguhan, bukan fallback `|| "-"`. NIK "-" tidak lagi lolos
 *     sebagai data sah.
 *  4. Waktu diparse dengan offset +07:00 eksplisit, sehingga jadwal tidak
 *     bergeser 7 jam saat server berjalan di UTC.
 *  5. Anggota rombongan ikut mendapat identitas, OCR, dan enrollment wajah
 *     sendiri — mereka juga melewati gate.
 *  6. GET tidak lagi mengembalikan dump seluruh data tamu tanpa autentikasi.
 */

import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import type { StatusAkses } from "@prisma/client";
import { labelStatusLama } from "@/lib/gate-core";

/** Nilai StatusAkses yang sah untuk aksi OVERRIDE super admin. */
const STATUS_AKSES_SAH = new Set<string>([
  "MENUNGGU_PERSETUJUAN", "DISETUJUI", "DITOLAK", "DIBATALKAN",
  "DI_KAWASAN", "DI_AREA_GEDUNG", "DI_LOBBY", "BERTEMU_KARYAWAN", "SELESAI",
]);
import { validasiNik, bersihkanNik, hashNik, samarkanNik } from "@/lib/nik";
import { buatTiketToken, buatKodeKunjungan } from "@/lib/ticket";
import {
  kirimTiket,
  kirimPenolakan,
  kirimPerpanjangan,
  type PenerimaTiket,
} from "@/lib/email-tiket";
import { ambilGambarDariForm, ambilDokumenDariForm, simpanBerkas, simpanBase64 } from "@/lib/storage";
import { gedungUntukDepartemen } from "@/lib/departemen";
import {
  scanKtp,
  embedWajah,
  b64KeBuffer,
  AiServiceError,
  type Berkas,
} from "@/lib/ai-client";
import { pastikanBerwenang, responsError, TidakBerwenangError } from "@/lib/auth-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Zona waktu tetap: seluruh jadwal kunjungan memakai WIB. */
const OFFSET_WIB = "+07:00";

/**
 * TODO(data master): departemen → gedung.
 *
 * Formulir di frontend tidak punya field "Gedung Tujuan", padahal petugas
 * dan tamu membutuhkannya, dan DSS memakainya sebagai salah satu kriteria.
 * Dua pilihan: tambahkan select "Gedung Tujuan" di Step 2, atau turunkan dari
 * departemen lewat peta di bawah ini. Peta ini contoh — ganti dengan data
 * master perusahaan yang sebenarnya.
 */
const GEDUNG_PER_DEPARTEMEN: Record<string, string> = {
  "Departemen Produksi": "Gedung Produksi",
  "Departemen Pemeliharaan": "Gedung Pemeliharaan",
  "Departemen K3 & Lingkungan": "Gedung K3",
  "Departemen SDM": "Gedung Administrasi",
  "Departemen Keuangan": "Gedung Administrasi",
  "Departemen Pemasaran": "Gedung Administrasi",
  "Departemen Logistik": "Gedung Logistik",
  "Departemen IT": "Gedung Administrasi",
  "Departemen Hukum & Kepatuhan": "Gedung Administrasi",
  "Departemen Riset & Pengembangan": "Gedung Riset",
};

type AnggotaMasuk = {
  nama?: string;
  email?: string;
  noTelp?: string;
  nik?: string;
  ktpScanId?: string;
  faceId?: string;
};

// ═════════════════════════════════ POST ══════════════════════════════════════

export async function POST(request: Request) {
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { ok: false, message: "Format permintaan tidak dikenali." },
      { status: 400 }
    );
  }

  const ambil = (kunci: string) => {
    const v = formData.get(kunci);
    return typeof v === "string" ? v.trim() : "";
  };

  // ── 1. Kumpulkan dan validasi masukan ──────────────────────────────────────
  const namaTamu = ambil("namaTamu") || ambil("nama");
  const asalInstansi = ambil("asalInstansi") || ambil("instansi");
  const email = ambil("email").toLowerCase();
  const noTelp = ambil("noTelp") || ambil("telepon");
  const nikMentah = ambil("nik");
  const karyawanDituju = ambil("karyawanDituju") || ambil("petugas");
  const departemen = ambil("departemen");
  const tujuanKunjungan = ambil("tujuanKunjungan") || ambil("tujuan");
  const tglMasuk = ambil("tanggalCheckIn");
  const jamMasuk = ambil("jamCheckIn");
  const tglKeluar = ambil("tanggalCheckOut");
  const jamKeluar = ambil("jamCheckOut");
  // Gedung tujuan: DB (manajemen departemen) dulu, lalu fallback hardcoded.
  const gedungTujuan = ambil("gedungTujuan") || (await gedungUntukDepartemen(departemen));

  const ktpScanId = ambil("ktpScanId") || null;
  const faceId = ambil("faceId") || null;

  const kesalahan: string[] = [];
  if (!namaTamu) kesalahan.push("Nama tamu wajib diisi");
  if (!asalInstansi) kesalahan.push("Asal instansi wajib diisi");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) kesalahan.push("Format email tidak valid");
  if (!/^\d{10,15}$/.test(bersihkanNik(noTelp))) kesalahan.push("Nomor telepon tidak valid");
  if (!karyawanDituju) kesalahan.push("Karyawan yang dituju wajib diisi");
  if (!departemen) kesalahan.push("Departemen wajib dipilih");
  if (!tujuanKunjungan) kesalahan.push("Tujuan kunjungan wajib diisi");
  if (!tglMasuk || !jamMasuk) kesalahan.push("Jadwal check-in wajib diisi");
  if (!tglKeluar || !jamKeluar) kesalahan.push("Jadwal check-out wajib diisi");

  const cekNik = validasiNik(nikMentah);
  if (!cekNik.valid) {
    kesalahan.push(`NIK tidak valid: ${cekNik.masalah.join("; ")}`);
  }

  // Waktu dengan offset eksplisit. Tanpa "+07:00", `new Date("...T09:00")`
  // diparse sebagai waktu lokal server — di server UTC jadwal bergeser 7 jam.
  const waktuCheckIn = new Date(`${tglMasuk}T${jamMasuk}:00${OFFSET_WIB}`);
  const waktuCheckOut = new Date(`${tglKeluar}T${jamKeluar}:00${OFFSET_WIB}`);
  const tanggalKunjungan = new Date(`${tglMasuk}T00:00:00${OFFSET_WIB}`);

  if (Number.isNaN(waktuCheckIn.getTime()) || Number.isNaN(waktuCheckOut.getTime())) {
    kesalahan.push("Format tanggal atau jam tidak dikenali");
  } else if (waktuCheckOut <= waktuCheckIn) {
    kesalahan.push("Waktu check-out harus lebih lambat dari check-in");
  }

  // ── Anggota rombongan ──
  let anggotaMasuk: AnggotaMasuk[] = [];
  const rombonganMentah = ambil("anggotaRombongan");
  if (rombonganMentah) {
    try {
      const diparse = JSON.parse(rombonganMentah);
      if (Array.isArray(diparse)) anggotaMasuk = diparse as AnggotaMasuk[];
    } catch {
      kesalahan.push("Data anggota rombongan tidak dapat dibaca");
    }
  }
  anggotaMasuk = anggotaMasuk.filter((a) => (a?.nama ?? "").trim().length > 0);

  anggotaMasuk.forEach((a, i) => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((a.email ?? "").trim())) {
      kesalahan.push(`Email anggota rombongan ke-${i + 1} tidak valid`);
    }
    // NIK anggota WAJIB & valid: wajah anggota hanya bisa ditaut ke sebuah
    // IdentitasTamu yang berkunci NIK (lihat 3e). Tanpa NIK valid, anggota tak
    // akan punya galeri wajah sehingga MUSTAHIL dicocokkan di gate — sama seperti
    // syarat tamu utama, bukan opsional.
    if (!validasiNik(a.nik ?? "").valid) {
      kesalahan.push(`NIK anggota rombongan ke-${i + 1} tidak valid (wajib 16 digit yang benar)`);
    }
    // Selfie WAJIB ter-enroll: faceId adalah bukti embedding tersimpan di server.
    // Tanpa ini, verifikasi wajah per-anggota 1:N di gate tidak mungkin.
    if (!(a.faceId ?? "").trim()) {
      kesalahan.push(`Foto selfie anggota rombongan ke-${i + 1} wajib diunggah dan terdeteksi`);
    }
  });

  if (kesalahan.length > 0) {
    return NextResponse.json(
      { ok: false, message: kesalahan.join(". "), kesalahan },
      { status: 400 }
    );
  }

  const nik = bersihkanNik(nikMentah);

  // ── 2. Jalankan OCR / enrollment yang belum dilakukan di frontend ──────────
  // Jalur normal: frontend sudah memanggil /api/ai/ktp-scan dan
  // /api/ai/face-check, lalu mengirim scanId + faceId. Blok di bawah ini
  // menangani klien yang mengirim berkas langsung (klien lama, atau tamu yang
  // mengunggah saat AI service sedang mati lalu mencoba lagi).
  let ktpPath: string | null = null;
  let selfiePath: string | null = null;
  let suratTugasPath: string | null = null;
  let faceIdFinal = faceId;
  let ktpScanIdFinal = ktpScanId;

  try {
    const berkasKtp = await ambilGambarDariForm(formData, "ktp");
    if (berkasKtp) {
      const pathTersimpan: string = await simpanBerkas(
        "ktp-asli",
        berkasKtp.buffer,
        berkasKtp.namaBerkas,
        berkasKtp.tipeMime
      );
      ktpPath = pathTersimpan;
      if (!ktpScanIdFinal) {
        ktpScanIdFinal = await jalankanOcrSusulan(berkasKtp, pathTersimpan);
      }
    }

    const berkasSelfie = await ambilGambarDariForm(formData, "selfie");
    if (berkasSelfie) {
      const pathTersimpan: string = await simpanBerkas(
        "wajah",
        berkasSelfie.buffer,
        berkasSelfie.namaBerkas,
        berkasSelfie.tipeMime
      );
      selfiePath = pathTersimpan;
      if (!faceIdFinal) {
        faceIdFinal = await jalankanEnrollmentSusulan(berkasSelfie, pathTersimpan);
      }
    }

    // Surat tugas (opsional) — PDF/Word, divalidasi ulang di server.
    const berkasSurat = await ambilDokumenDariForm(formData, "suratTugas");
    if (berkasSurat) {
      suratTugasPath = await simpanBerkas(
        "surat-tugas",
        berkasSurat.buffer,
        berkasSurat.namaBerkas,
        berkasSurat.tipeMime
      );
    }
  } catch (e) {
    return NextResponse.json({ ok: false, message: (e as Error).message }, { status: 400 });
  }

  // ── 3. Simpan: satu transaksi, supaya tidak ada kunjungan tanpa identitas ──
  const tiketToken = buatTiketToken();

  let hasilSimpan: { id: number; kodeKunjungan: string };
  try {
    hasilSimpan = await prisma.$transaction(async (tx) => {
      // 3a. Identitas tamu utama — dicari lewat hash NIK, dibuat kalau belum ada.
      const identitas = await tx.identitasTamu.upsert({
        where: { nikHash: hashNik(nik) },
        update: { nama: namaTamu },
        create: { nikHash: hashNik(nik), nik, nama: namaTamu },
      });

      // 3b. Enrollment wajah — hanya kalau orang ini belum punya wajah aktif.
      await tautkanWajah(tx, identitas.id, faceIdFinal);

      // 3c. Baris kunjungan.
      const tamu = await tx.tamu.create({
        data: {
          identitasTamuId: identitas.id,
          namaTamu,
          asalInstansi,
          email,
          noTelp,
          nik,
          karyawanDituju,
          departemen,
          tujuanKunjungan,
          gedungTujuan,
          waktuCheckIn,
          waktuCheckOut,
          tanggalKunjungan,
          ktpPath,
          selfiePath,
          suratTugasPath,
          tiketToken,
          statusAkses: "MENUNGGU_PERSETUJUAN",
          // Kolom lama tetap diisi agar dashboard yang ada tidak pecah.
          statusKunjungan: "Menunggu pendaftaran",
          status: "Menunggu",
          tipeTamu: "regular",
        },
        select: { id: true },
      });

      const kodeKunjungan = buatKodeKunjungan(tamu.id);
      await tx.tamu.update({ where: { id: tamu.id }, data: { kodeKunjungan } });

      // 3d. Tautkan jejak OCR ke kunjungan + catat koreksi tamu.
      await catatKoreksiOcr(tx, ktpScanIdFinal, tamu.id, namaTamu, nik, "UTAMA");

      // 3e. Anggota rombongan — masing-masing dengan identitas & wajah sendiri.
      for (const anggota of anggotaMasuk) {
        const nikAnggota = bersihkanNik(anggota.nik ?? "");
        let identitasAnggotaId: number | null = null;

        if (nikAnggota && validasiNik(nikAnggota).valid) {
          const identitasAnggota = await tx.identitasTamu.upsert({
            where: { nikHash: hashNik(nikAnggota) },
            update: { nama: (anggota.nama ?? "").trim() },
            create: {
              nikHash: hashNik(nikAnggota),
              nik: nikAnggota,
              nama: (anggota.nama ?? "").trim(),
            },
          });
          identitasAnggotaId = identitasAnggota.id;
          await tautkanWajah(tx, identitasAnggota.id, anggota.faceId ?? null);
        }

        await tx.anggotaRombongan.create({
          data: {
            tamuId: tamu.id,
            nama: (anggota.nama ?? "").trim(),
            email: (anggota.email ?? "").trim().toLowerCase(),
            noTelp: (anggota.noTelp ?? "").trim(),
            nik: nikAnggota || null,
            identitasTamuId: identitasAnggotaId,
          },
        });

        await catatKoreksiOcr(
          tx,
          anggota.ktpScanId ?? null,
          tamu.id,
          (anggota.nama ?? "").trim(),
          nikAnggota,
          "ROMBONGAN"
        );
      }

      return { id: tamu.id, kodeKunjungan };
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return NextResponse.json(
        { ok: false, message: "Terjadi bentrokan data saat menyimpan. Mohon kirim ulang formulir." },
        { status: 409 }
      );
    }
    console.error("[tamu:POST] gagal menyimpan:", e, "nik:", samarkanNik(nik));
    return NextResponse.json(
      { ok: false, message: "Gagal menyimpan data registrasi." },
      { status: 500 }
    );
  }

  // ── 4. Email keputusan DIPINDAHKAN ke PATCH (setujui/tolak). ───────────────
  // Saat registrasi, tamu hanya menerima konfirmasi di UI bahwa form
  // terkirim dan diminta menunggu email keputusan. QR tiket baru dikirim
  // setelah admin departemen menyetujui kunjungan.
  return NextResponse.json({
    ok: true,
    data: {
      id: hasilSimpan.id,
      kodeKunjungan: hasilSimpan.kodeKunjungan,
      tiketToken,
    },
  });
}

// ─────────────────────────────── Pembantu POST ───────────────────────────────

/** OCR susulan bila frontend mengirim berkas tanpa scanId. */
async function jalankanOcrSusulan(berkas: Berkas, fotoAsliPath: string): Promise<string | null> {
  const { randomUUID } = await import("node:crypto");
  try {
    const hasil = await scanKtp(berkas);
    if (!hasil.ok) return null;

    const id = randomUUID();
    const fotoCropPath = hasil.cropB64 ? await simpanBase64("ktp-crop", hasil.cropB64) : null;

    await prisma.hasilOcrKtp.create({
      data: {
        id,
        namaOcr: hasil.nama,
        nikOcr: bersihkanNik(hasil.nik ?? "") || null,
        confNama: hasil.confNama,
        confNik: hasil.confNik,
        skorDeteksi: hasil.skorDeteksi,
        modelDeteksi: hasil.modelDeteksi,
        modelOcr: hasil.modelOcr,
        latencyMs: hasil.latencyMs,
        fotoAsliPath,
        fotoCropPath,
      },
    });
    return id;
  } catch (e) {
    // OCR gagal bukan alasan membatalkan registrasi — data sudah diisi tamu.
    if (e instanceof AiServiceError) {
      console.warn("[tamu:POST] OCR susulan gagal:", e.kode, e.message);
      return null;
    }
    console.error("[tamu:POST] OCR susulan error:", e);
    return null;
  }
}

/** Enrollment susulan bila frontend mengirim selfie tanpa faceId. */
async function jalankanEnrollmentSusulan(
  berkas: Berkas,
  fotoPath: string
): Promise<string | null> {
  const { randomUUID } = await import("node:crypto");
  try {
    const hasil = await embedWajah(berkas);
    if (!hasil.ok || !hasil.embeddingB64) return null;

    const id = randomUUID();
    await prisma.wajahPending.create({
      data: {
        id,
        embedding: b64KeBuffer(hasil.embeddingB64),
        dimensi: hasil.dimensi,
        modelVersi: hasil.modelVersi,
        kualitas: hasil.kualitas,
        fotoPath,
      },
    });
    return id;
  } catch (e) {
    console.warn("[tamu:POST] enrollment susulan gagal:", (e as Error).message);
    return null;
  }
}

/**
 * Pindahkan embedding dari WajahPending ke WajahTamu.
 *
 * Kalau orang ini sudah punya wajah aktif, embedding baru TIDAK ditambahkan —
 * inilah penerapan aturan "tamu terdaftar tidak perlu enrollment ulang".
 * Baris pending-nya tetap ditandai terpakai supaya tidak ikut dibersihkan
 * sebagai sampah dan jejaknya tetap ada.
 */
async function tautkanWajah(
  tx: Prisma.TransactionClient,
  identitasTamuId: number,
  faceId: string | null
): Promise<void> {
  if (!faceId) return;

  const pending = await tx.wajahPending.findUnique({ where: { id: faceId } });
  if (!pending || pending.dipakai) return;

  const sudahAda = await tx.wajahTamu.count({
    where: { identitasTamuId, aktif: true, modelVersi: pending.modelVersi },
  });

  if (sudahAda === 0) {
    await tx.wajahTamu.create({
      data: {
        identitasTamuId,
        embedding: pending.embedding,
        dimensi: pending.dimensi,
        modelVersi: pending.modelVersi,
        kualitas: pending.kualitas,
        fotoPath: pending.fotoPath,
        aktif: true,
      },
    });
  }

  await tx.wajahPending.update({ where: { id: faceId }, data: { dipakai: true } });
}

/**
 * Tautkan jejak OCR ke kunjungan dan catat apakah tamu mengoreksi bacaan model.
 *
 * Kolom `namaDikoreksi` / `nikDikoreksi` inilah yang nanti memberi angka
 * akurasi OCR di kondisi nyata, tanpa perlu menganotasi ulang data lapangan.
 */
async function catatKoreksiOcr(
  tx: Prisma.TransactionClient,
  scanId: string | null,
  tamuId: number,
  namaFinal: string,
  nikFinal: string,
  peran: "UTAMA" | "ROMBONGAN"
): Promise<void> {
  if (!scanId) return;

  const jejak = await tx.hasilOcrKtp.findUnique({ where: { id: scanId } });
  if (!jejak) return;

  await tx.hasilOcrKtp.update({
    where: { id: scanId },
    data: {
      tamuId,
      peran,
      namaFinal,
      nikFinal: nikFinal || null,
      // Perbandingan nama dibuat longgar (huruf besar/kecil dan spasi ganda
      // tidak dihitung sebagai koreksi) agar angkanya mencerminkan kesalahan
      // baca, bukan perbedaan format.
      namaDikoreksi:
        (jejak.namaOcr ?? "").replace(/\s+/g, " ").trim().toUpperCase() !==
        namaFinal.replace(/\s+/g, " ").trim().toUpperCase(),
      nikDikoreksi: (jejak.nikOcr ?? "") !== nikFinal,
    },
  });
}

// ═════════════════════════════════ GET ═══════════════════════════════════════

/**
 * GET /api/tamu?email=...   → riwayat kunjungan milik email tersebut
 * GET /api/tamu             → seluruh data (WAJIB autentikasi petugas/admin)
 *
 * Versi lama mengembalikan seluruh data tamu lengkap dengan NIK, email, dan
 * nomor telepon kepada siapa pun yang membuka URL-nya. Di sini jalur tanpa
 * parameter dijaga, dan jalur per-email hanya memaparkan data milik pemilik
 * email itu, dengan NIK disamarkan.
 */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const email = searchParams.get("email")?.trim().toLowerCase();

    if (email) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return NextResponse.json({ ok: false, message: "Email tidak valid." }, { status: 400 });
      }

      const dataKunjungan = await prisma.tamu.findMany({
        where: { OR: [{ email }, { anggotaRombongan: { some: { email } } }] },
        include: {
          anggotaRombongan: { select: { id: true, nama: true, email: true, noTelp: true, statusAkses: true } },
          gateEvents: {
            select: { gate: true, metode: true, hasil: true, createdAt: true, anggotaRombonganId: true },
            orderBy: { createdAt: "asc" },
          },
          logTracking: true,
        },
        orderBy: { id: "desc" },
        take: 50,
      });

      if (dataKunjungan.length === 0) {
        return NextResponse.json({ ok: false, message: "Data tidak ditemukan" }, { status: 404 });
      }

      // Bentuk respons sengaja dipersempit: tamu tidak perlu melihat NIK penuh
      // atau token tiket orang lain di payload yang sama.
      const data = dataKunjungan.map((t) => {
        // Peta id anggota → nama, untuk menandai peserta pada tiap log.
        const namaPeserta = (anggotaRombonganId: number | null): string =>
          anggotaRombonganId == null
            ? t.namaTamu
            : t.anggotaRombongan.find((a) => a.id === anggotaRombonganId)?.nama ?? "Anggota";

        return {
          id: t.id,
          kodeKunjungan: t.kodeKunjungan,
          namaTamu: t.namaTamu,
          asalInstansi: t.asalInstansi,
          email: t.email,
          noTelp: t.noTelp,
          nik: t.nik ? samarkanNik(t.nik) : null,
          departemen: t.departemen,
          karyawanDituju: t.karyawanDituju,
          gedungTujuan: t.gedungTujuan,
          tujuanKunjungan: t.tujuanKunjungan,
          tanggalKunjungan: t.tanggalKunjungan,
          waktuCheckIn: t.waktuCheckIn,
          waktuCheckOut: t.waktuCheckOut,
          aktualCheckIn: t.aktualCheckIn,
          aktualCheckOut: t.aktualCheckOut,
          // statusAkses di sini = status PRIBADI ketua (tiap peserta punya status
          // sendiri). QR/tiketToken TIDAK lagi dipaparkan ke klien — tiket dikirim
          // lewat email tiap peserta (lihat endpoint kirim-ulang).
          statusAkses: t.statusAkses,
          statusKunjungan: t.statusKunjungan,
          // Turunan: "kunjungan selesai keseluruhan" hanya bila ketua DAN semua
          // anggota sudah SELESAI. Tidak disimpan, dihitung saat baca.
          selesaiKeseluruhan:
            t.statusAkses === "SELESAI" &&
            t.anggotaRombongan.every((a) => a.statusAkses === "SELESAI"),
          anggotaRombongan: t.anggotaRombongan.map((a) => ({
            id: a.id,
            nama: a.nama,
            email: a.email,
            noTelp: a.noTelp,
            statusAkses: a.statusAkses,
          })),
          riwayatGate: t.gateEvents.map((g) => ({
            gate: g.gate,
            metode: g.metode,
            hasil: g.hasil,
            waktu: g.createdAt,
            peserta: namaPeserta(g.anggotaRombonganId),
          })),
          // Dipertahankan untuk kompatibilitas dashboard yang masih membaca ini.
          riwayatTap: t.logTracking.map((log) => ({
            lokasiGate: log.lokasiTap,
            waktuTap: log.waktuTap,
            jenisTap: log.jenisTap,
            peserta: namaPeserta(log.anggotaRombonganId),
          })),
        };
      });

      return NextResponse.json({ ok: true, message: "Sukses", data });
    }

    // Tanpa parameter email = permintaan daftar penuh. Hanya untuk petugas.
    const sesiDaftar = await pastikanBerwenang(request, ["PETUGAS", "KARYAWAN", "ADMIN"]);

    const { searchParams: sp } = new URL(request.url);
    const batas = Math.min(Number(sp.get("limit") ?? "200"), 500);

    // Scoping per departemen: admin departemen (peran KARYAWAN) hanya boleh
    // melihat tamu departemennya — disaring di SERVER, bukan hanya di klien,
    // agar data departemen lain tidak pernah terkirim ke browser. ADMIN (super/
    // monitoring) dan PETUGAS tetap melihat semua.
    const filterDepartemen =
      sesiDaftar.peran === "KARYAWAN" && sesiDaftar.departemen
        ? { departemen: sesiDaftar.departemen }
        : {};

    const semuaTamu = await prisma.tamu.findMany({
      where: filterDepartemen,
      include: {
        anggotaRombongan: { select: { nama: true, email: true, noTelp: true } },
        logTracking: true,
        gateEvents: {
          select: { gate: true, metode: true, hasil: true, skor: true, createdAt: true },
          orderBy: { createdAt: "asc" },
        },
        evaluasiDss: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: {
            id: true,
            metode: true,
            skor: true,
            peringkat: true,
            rekomendasi: true,
            detailKriteria: true,
            keputusanKaryawan: true,
            alasanKeputusan: true,
            diputuskanOleh: true,
            diputuskanPada: true,
            createdAt: true,
          },
        },
      },
      orderBy: { id: "desc" },
      take: batas,
    });

    const result = semuaTamu.map((t) => ({
      id: t.id,
      kodeKunjungan: t.kodeKunjungan,
      // Alias ganda dipertahankan karena dashboard lama memakai keduanya.
      name: t.namaTamu,
      namaTamu: t.namaTamu,
      asalInstansi: t.asalInstansi,
      instansi: t.asalInstansi,
      email: t.email,
      phone: t.noTelp,
      noTelp: t.noTelp,
      nik: t.nik,
      nfcId: t.nfcId,
      kartuNfcId: t.kartuNfcId,
      gedungTujuan: t.gedungTujuan,
      aksesAktif: t.aksesAktif,
      departemen: t.departemen,
      karyawan: t.karyawanDituju,
      karyawanDituju: t.karyawanDituju,
      tujuanKunjungan: t.tujuanKunjungan,
      tipeTamu: t.tipeTamu ?? "regular",
      status: t.status,
      statusKunjungan: t.statusKunjungan,
      statusAkses: t.statusAkses,
      tanggalKunjungan: t.tanggalKunjungan,
      waktuCheckIn: t.waktuCheckIn,
      waktuCheckOut: t.waktuCheckOut,
      visitDate: t.waktuCheckIn,
      visitTime: t.waktuCheckIn
        ? new Date(t.waktuCheckIn).toLocaleTimeString("id-ID", {
            hour: "2-digit",
            minute: "2-digit",
            timeZone: "Asia/Jakarta",
          })
        : "-",
      checkin: t.aktualCheckIn ?? null,
      checkout: t.aktualCheckOut ?? null,
      sudahEnrollWajah: Boolean(t.identitasTamuId),
      suratTugasPath: t.suratTugasPath ?? null,
      riwayatGate: t.gateEvents.map((g) => ({
        gate: g.gate,
        metode: g.metode,
        hasil: g.hasil,
        skor: g.skor,
        waktu: g.createdAt,
      })),
      riwayatTap: t.logTracking.map((log: any) => ({
        lokasiGate: log.lokasiTap,
        waktuTap: log.waktuTap,
        jenisTap: log.jenisTap,
      })),
      anggotaRombongan: t.anggotaRombongan,
      evaluasiDss: (t as any).evaluasiDss?.[0] ?? null,
    }));

    return NextResponse.json(result);
  } catch (e) {
    if (e instanceof TidakBerwenangError) return responsError(e);
    console.error("[tamu:GET] gagal:", e);
    return NextResponse.json(
      { ok: false, message: "Gagal mengambil data." },
      { status: 500 }
    );
  }
}

// ═════════════════════════════════ PATCH ═════════════════════════════════════

/**
 * PATCH /api/tamu — persetujuan kunjungan oleh karyawan.
 *
 * Alur tap NFC yang lama (CHECKIN / MASUK_AREA / CHECKOUT) dipindahkan ke
 * POST /api/gate/verify, yang memverifikasi wajah dan menulis GateEvent.
 * Endpoint ini kini hanya menangani keputusan persetujuan — satu-satunya hal
 * yang harus diulang tamu lama pada kunjungan berikutnya.
 *
 * Catatan: cabang `aksi === "CHECKIN" && statusKunjungan === "Check-in"` pada
 * versi lama tidak pernah tereksekusi — blok CHECKIN di atasnya sudah lebih
 * dulu membalas "tiket expired". Logikanya tidak dipindahkan ke sini.
 */
export async function PATCH(request: Request) {
  try {
    const sesi = await pastikanBerwenang(request, ["KARYAWAN", "ADMIN"]);
    const body = await request.json();
    const {
      idTamu, aksi, alasan,
      tanggalCheckOut, jamCheckOut, waktuCheckOutBaru,
      tanggalCheckIn, jamCheckIn, waktuCheckInBaru,
    } = body as {
      idTamu?: number | string;
      aksi?: string;
      alasan?: string;
      tanggalCheckOut?: string;
      jamCheckOut?: string;
      waktuCheckOutBaru?: string;
      tanggalCheckIn?: string;
      jamCheckIn?: string;
      waktuCheckInBaru?: string;
    };

    if (!idTamu || !aksi) {
      return NextResponse.json(
        { ok: false, message: "Parameter idTamu dan aksi wajib diisi." },
        { status: 400 }
      );
    }

    const id = Number(idTamu);
    const tamu = await prisma.tamu.findUnique({
      where: { id },
      select: {
        id: true,
        statusAkses: true,
        email: true,
        namaTamu: true,
        departemen: true,
        kodeKunjungan: true,
        tiketToken: true,
        tujuanKunjungan: true,
        gedungTujuan: true,
        karyawanDituju: true,
        tanggalKunjungan: true,
        waktuCheckIn: true,
        waktuCheckOut: true,
        anggotaRombongan: { select: { id: true, nama: true, email: true, tiketToken: true } },
      },
    });
    if (!tamu) {
      return NextResponse.json({ ok: false, message: "Data tamu tidak ditemukan." }, { status: 404 });
    }

    // Admin departemen (peran KARYAWAN) hanya boleh menindak tamu departemennya
    // sendiri — berlaku untuk SETUJUI/TOLAK/PERPANJANG/UBAH_JADWAL. ADMIN &
    // SUPER_ADMIN lintas departemen (superset, lolos cek ini).
    if (sesi.peran === "KARYAWAN" && sesi.departemen && tamu.departemen !== sesi.departemen) {
      return NextResponse.json(
        { ok: false, message: "Tamu ini bukan dari departemen Anda." },
        { status: 403 }
      );
    }

    // ── PERPANJANG waktu check-out (Tugas C) ──────────────────────────────────
    // Dipisah dari SETUJUI/TOLAK: perpanjangan berlaku untuk tamu yang SUDAH
    // disetujui dan masih di dalam kawasan, bukan yang menunggu persetujuan.
    if (aksi === "PERPANJANG") {
      const bolehDiperpanjang: string[] = [
        "DISETUJUI",
        "DI_KAWASAN",
        "DI_AREA_GEDUNG",
        "DI_LOBBY",
        "BERTEMU_KARYAWAN",
      ];
      if (!bolehDiperpanjang.includes(tamu.statusAkses)) {
        return NextResponse.json(
          {
            ok: false,
            message:
              tamu.statusAkses === "SELESAI"
                ? "Kunjungan sudah selesai (check-out), tidak bisa diperpanjang."
                : `Status ${tamu.statusAkses} tidak bisa diperpanjang.`,
          },
          { status: 409 }
        );
      }

      // Waktu baru: terima ISO langsung, atau tanggal+jam (diparse +07:00 WIB).
      const baru = waktuCheckOutBaru
        ? new Date(waktuCheckOutBaru)
        : tanggalCheckOut && jamCheckOut
          ? new Date(`${tanggalCheckOut}T${jamCheckOut}:00${OFFSET_WIB}`)
          : null;

      if (!baru || Number.isNaN(baru.getTime())) {
        return NextResponse.json(
          { ok: false, message: "Waktu check-out baru tidak valid." },
          { status: 400 }
        );
      }
      const lama = tamu.waktuCheckOut ? new Date(tamu.waktuCheckOut) : null;
      if (lama && baru.getTime() <= lama.getTime()) {
        return NextResponse.json(
          { ok: false, message: "Waktu check-out baru harus lebih lambat dari yang sekarang." },
          { status: 400 }
        );
      }
      if (baru.getTime() <= Date.now()) {
        return NextResponse.json(
          { ok: false, message: "Waktu check-out baru harus di masa depan." },
          { status: 400 }
        );
      }

      const fmtWib = (d: Date | null) =>
        d
          ? d.toLocaleString("id-ID", {
              day: "2-digit",
              month: "short",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
              timeZone: "Asia/Jakarta",
            })
          : "-";

      // Simpan perubahan + catat jejak di LogTracking (bukan GateEvent, sesuai
      // keputusan: enum GateEvent tidak punya nilai "PERPANJANGAN").
      await prisma.$transaction(async (tx) => {
        await tx.tamu.update({
          where: { id },
          data: { waktuCheckOut: baru },
        });
        await tx.logTracking.create({
          data: {
            tamuId: id,
            lokasiTap: `Perpanjangan check-out: ${fmtWib(lama)} → ${fmtWib(baru)} oleh ${sesi.nama}`,
            jenisTap: "PERPANJANGAN",
            kartuNfcId: null,
          },
        });
      });

      // Email pemberitahuan (tiket lama tetap berlaku — tidak menerbitkan QR baru).
      const penerimaP: PenerimaTiket[] = [];
      if (tamu.email) penerimaP.push({ email: tamu.email, nama: tamu.namaTamu });
      for (const a of tamu.anggotaRombongan) {
        const e = (a.email ?? "").trim().toLowerCase();
        if (e && e !== (tamu.email ?? "").toLowerCase()) {
          penerimaP.push({ email: e, nama: (a.nama ?? "Anggota Rombongan").trim() });
        }
      }

      let emailTerkirim = 0;
      let emailGagal = 0;
      try {
        if (penerimaP.length > 0 && tamu.kodeKunjungan) {
          const hasil = await kirimPerpanjangan(penerimaP, {
            kodeKunjungan: tamu.kodeKunjungan,
            karyawanDituju: tamu.karyawanDituju ?? "-",
            waktuCheckOutBaru: baru,
            diperpanjangOleh: sesi.nama,
          });
          emailTerkirim = hasil.terkirim;
          emailGagal = hasil.gagal.length;
        }
      } catch (e) {
        console.warn("[tamu:PATCH] email perpanjangan gagal:", e);
      }

      return NextResponse.json({
        ok: true,
        message: `Waktu check-out diperpanjang sampai ${fmtWib(baru)} WIB.`,
        waktuCheckOut: baru,
        emailTerkirim,
        emailGagal,
      });
    }

    // ── UBAH JADWAL (admin/super admin): ganti waktu check-in & check-out ──────
    // Boleh untuk tamu yang menunggu maupun sudah disetujui/di-kawasan, SELAMA
    // belum SELESAI/DITOLAK. Tiket (QR) lama tetap berlaku — jadwal tak membuat
    // QR baru; jendela waktu gate mengikuti tanggalKunjungan baru.
    if (aksi === "UBAH_JADWAL") {
      const parseWaktu = (iso?: string, tgl?: string, jam?: string): Date | null => {
        if (iso) {
          const d = new Date(iso);
          return Number.isNaN(d.getTime()) ? null : d;
        }
        if (tgl && jam) {
          const d = new Date(`${tgl}T${jam}:00${OFFSET_WIB}`);
          return Number.isNaN(d.getTime()) ? null : d;
        }
        return null;
      };

      if (tamu.statusAkses === "SELESAI" || tamu.statusAkses === "DITOLAK") {
        return NextResponse.json(
          { ok: false, message: `Kunjungan berstatus ${tamu.statusAkses} tidak bisa dijadwal ulang.` },
          { status: 409 }
        );
      }

      const ci =
        parseWaktu(waktuCheckInBaru, tanggalCheckIn, jamCheckIn) ??
        (tamu.waktuCheckIn ? new Date(tamu.waktuCheckIn) : null);
      const co =
        parseWaktu(waktuCheckOutBaru, tanggalCheckOut, jamCheckOut) ??
        (tamu.waktuCheckOut ? new Date(tamu.waktuCheckOut) : null);

      if (!ci || !co || Number.isNaN(ci.getTime()) || Number.isNaN(co.getTime())) {
        return NextResponse.json({ ok: false, message: "Jadwal baru tidak valid." }, { status: 400 });
      }
      if (co.getTime() <= ci.getTime()) {
        return NextResponse.json(
          { ok: false, message: "Waktu check-out harus lebih lambat dari check-in." },
          { status: 400 }
        );
      }

      const fmtJadwal = (d: Date) =>
        d.toLocaleString("id-ID", {
          day: "2-digit",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
          timeZone: "Asia/Jakarta",
        });

      await prisma.$transaction(async (tx) => {
        await tx.tamu.update({
          where: { id },
          // tanggalKunjungan ikut check-in baru (dipakai jendela waktu gate).
          data: { waktuCheckIn: ci, waktuCheckOut: co, tanggalKunjungan: ci },
        });
        await tx.logTracking.create({
          data: {
            tamuId: id,
            lokasiTap: `Ubah jadwal → masuk ${fmtJadwal(ci)}, keluar ${fmtJadwal(co)} oleh ${sesi.nama}`,
            jenisTap: "UBAH_JADWAL",
            kartuNfcId: null,
          },
        });
      });

      return NextResponse.json({
        ok: true,
        message: `Jadwal diperbarui: ${fmtJadwal(ci)} – ${fmtJadwal(co)} WIB.`,
        waktuCheckIn: ci,
        waktuCheckOut: co,
      });
    }

    // ── BATAL (admin/super admin): batalkan kunjungan lintas status ──
    if (aksi === "BATAL") {
      if (["SELESAI", "DITOLAK", "DIBATALKAN"].includes(tamu.statusAkses)) {
        return NextResponse.json(
          { ok: false, message: `Kunjungan berstatus ${tamu.statusAkses} tidak bisa dibatalkan.` },
          { status: 409 }
        );
      }
      await prisma.$transaction(async (tx) => {
        await tx.tamu.update({
          where: { id },
          data: { statusAkses: "DIBATALKAN", status: "Dibatalkan", statusKunjungan: "Dibatalkan", aksesAktif: "" },
        });
        await tx.anggotaRombongan.updateMany({ where: { tamuId: id }, data: { statusAkses: "DIBATALKAN" } });
        await tx.logTracking.create({
          data: {
            tamuId: id,
            lokasiTap: `Kunjungan DIBATALKAN oleh ${sesi.nama}${alasan ? ` — ${alasan}` : ""}`,
            jenisTap: "BATAL",
            kartuNfcId: null,
          },
        });
      });
      // Pemberitahuan (best-effort, tidak memblokir).
      const penerima: PenerimaTiket[] = [];
      if (tamu.email) penerima.push({ email: tamu.email, nama: tamu.namaTamu });
      for (const a of tamu.anggotaRombongan) {
        const e = (a.email ?? "").trim().toLowerCase();
        if (e && e !== (tamu.email ?? "").toLowerCase()) penerima.push({ email: e, nama: (a.nama ?? "Anggota Rombongan").trim() });
      }
      if (penerima.length > 0 && tamu.kodeKunjungan) {
        void kirimPenolakan(penerima, {
          kodeKunjungan: tamu.kodeKunjungan,
          alasan: (alasan ?? "").trim() || "Kunjungan dibatalkan oleh pengelola.",
          karyawanDituju: tamu.karyawanDituju ?? "-",
          tanggalKunjungan: tamu.tanggalKunjungan ?? tamu.waktuCheckIn ?? "",
        }).catch(() => undefined);
      }
      return NextResponse.json({ ok: true, message: "Kunjungan dibatalkan." });
    }

    // ── OVERRIDE (hanya ADMIN/SUPER_ADMIN): paksa status akses ──
    if (aksi === "OVERRIDE") {
      if (sesi.peran === "KARYAWAN") {
        return NextResponse.json({ ok: false, message: "Override hanya untuk admin/super admin." }, { status: 403 });
      }
      const statusBaru = String((body as { statusBaru?: unknown }).statusBaru ?? "").trim().toUpperCase();
      if (!STATUS_AKSES_SAH.has(statusBaru)) {
        return NextResponse.json({ ok: false, message: "Status override tidak dikenal." }, { status: 400 });
      }
      await prisma.$transaction(async (tx) => {
        await tx.tamu.update({
          where: { id },
          data: {
            statusAkses: statusBaru as StatusAkses,
            status: labelStatusLama(statusBaru as StatusAkses),
            ...(statusBaru === "SELESAI" ? { aktualCheckOut: new Date(), aksesAktif: "" } : {}),
          },
        });
        await tx.logTracking.create({
          data: {
            tamuId: id,
            lokasiTap: `OVERRIDE status → ${statusBaru} oleh ${sesi.nama}${alasan ? ` — ${alasan}` : ""}`,
            jenisTap: "OVERRIDE",
            kartuNfcId: null,
          },
        });
      });
      return NextResponse.json({ ok: true, message: `Status di-override ke ${statusBaru}.` });
    }

    if (tamu.statusAkses !== "MENUNGGU_PERSETUJUAN") {
      return NextResponse.json(
        {
          ok: false,
          message: `Kunjungan ini sudah berstatus ${tamu.statusAkses} dan tidak bisa diputuskan lagi.`,
        },
        { status: 409 }
      );
    }

    if (aksi !== "SETUJUI" && aksi !== "TOLAK") {
      return NextResponse.json(
        { ok: false, message: "Aksi harus SETUJUI atau TOLAK." },
        { status: 400 }
      );
    }

    const disetujui = aksi === "SETUJUI";

    // Token final tiap peserta: pakai yang sudah ada, atau buat baru bila kosong.
    // Dihitung di luar transaksi (murni acak, tanpa DB) agar bisa dipakai untuk
    // email setelah commit. Tiap peserta kini punya QR/tiketToken sendiri.
    const tokenKetua = tamu.tiketToken ?? buatTiketToken();
    const tokenAnggota = new Map<number, string>();
    for (const a of tamu.anggotaRombongan) {
      tokenAnggota.set(a.id, a.tiketToken ?? buatTiketToken());
    }

    await prisma.$transaction(async (tx) => {
      await tx.tamu.update({
        where: { id },
        data: {
          statusAkses: disetujui ? "DISETUJUI" : "DITOLAK",
          statusKunjungan: disetujui ? "Selesai pendaftaran" : "Ditolak",
          status: disetujui ? "Diterima" : "Ditolak",
          // Pastikan ketua punya token saat disetujui (idempoten).
          ...(disetujui ? { tiketToken: tokenKetua } : { aksesAktif: "" }),
        },
      });

      // Anggota rombongan ikut status ketua. Saat disetujui, pastikan tiap
      // anggota punya tiketToken sendiri (unik → harus di-set per baris).
      if (disetujui) {
        for (const a of tamu.anggotaRombongan) {
          await tx.anggotaRombongan.update({
            where: { id: a.id },
            data: { statusAkses: "DISETUJUI", tiketToken: tokenAnggota.get(a.id)! },
          });
        }
      } else {
        await tx.anggotaRombongan.updateMany({
          where: { tamuId: id },
          data: { statusAkses: "DITOLAK" },
        });
      }

      await tx.evaluasiDss.updateMany({
        where: { tamuId: id, keputusanKaryawan: null },
        data: {
          keputusanKaryawan: disetujui ? "DISETUJUI" : "DITOLAK",
          alasanKeputusan: alasan ?? null,
          diputuskanOleh: sesi.nama,
          diputuskanPada: new Date(),
        },
      });
    });

    // ── Email keputusan DIKIRIM TANPA MEMBLOKIR respons ──────────────────────
    // Status DB sudah berubah di atas. Pengiriman SMTP bisa lambat/diblokir
    // jaringan, jadi tidak boleh menahan respons ke UI. Kita balas segera dan
    // kirim email di latar; kegagalan email hanya dicatat, tidak membatalkan
    // persetujuan. (transporter sudah diberi timeout agar gagal cepat.)

    // Penerima penolakan: ketua + anggota (tanpa QR).
    const penerimaSemua: PenerimaTiket[] = [];
    if (tamu.email) penerimaSemua.push({ email: tamu.email, nama: tamu.namaTamu });
    for (const a of tamu.anggotaRombongan) {
      const e = (a.email ?? "").trim().toLowerCase();
      if (e && e !== (tamu.email ?? "").toLowerCase()) {
        penerimaSemua.push({ email: e, nama: (a.nama ?? "Anggota Rombongan").trim() });
      }
    }

    const tglMasuk = tamu.waktuCheckIn
      ? new Date(tamu.waktuCheckIn).toISOString().slice(0, 10)
      : "";
    const jamMasuk = tamu.waktuCheckIn
      ? new Date(tamu.waktuCheckIn).toLocaleTimeString("id-ID", {
          hour: "2-digit",
          minute: "2-digit",
          timeZone: "Asia/Jakarta",
        })
      : "";

    let emailPending = false;
    if (disetujui && tamu.kodeKunjungan) {
      // Tiap peserta menerima QR tiketToken MILIKNYA SENDIRI (bukan QR bersama):
      // satu email per orang dengan tokennya masing-masing.
      const kodeKunjungan = tamu.kodeKunjungan;
      const dasarTiket = {
        kodeKunjungan,
        tujuanKunjungan: tamu.tujuanKunjungan,
        gedungTujuan: tamu.gedungTujuan ?? "Belum ditentukan",
        karyawanDituju: tamu.karyawanDituju ?? "-",
        tanggalCheckIn: tglMasuk,
        jamCheckIn: jamMasuk,
      };
      const tiketPeserta: Array<{ penerima: PenerimaTiket; tiketToken: string }> = [];
      if (tamu.email) {
        tiketPeserta.push({
          penerima: { email: tamu.email, nama: tamu.namaTamu },
          tiketToken: tokenKetua,
        });
      }
      for (const a of tamu.anggotaRombongan) {
        const e = (a.email ?? "").trim().toLowerCase();
        if (e) {
          tiketPeserta.push({
            penerima: { email: e, nama: (a.nama ?? "Anggota Rombongan").trim() },
            tiketToken: tokenAnggota.get(a.id)!,
          });
        }
      }

      if (tiketPeserta.length > 0) {
        emailPending = true;
        // fire-and-forget: tidak di-await, dikirim berurutan agar transporter
        // (koneksi Gmail) dipakai ulang; kegagalan hanya dicatat.
        void (async () => {
          for (const t of tiketPeserta) {
            try {
              const hasil = await kirimTiket([t.penerima], { ...dasarTiket, tiketToken: t.tiketToken });
              if (hasil.gagal.length > 0) {
                console.warn("[tamu:PATCH] email tiket gagal:", hasil.gagal);
              }
            } catch (e) {
              console.warn("[tamu:PATCH] pengiriman email tiket error:", e);
            }
          }
          console.log(
            `[tamu:PATCH] email tiket per-peserta selesai untuk ${kodeKunjungan} (${tiketPeserta.length} penerima)`
          );
        })();
      }
    } else if (!disetujui && tamu.kodeKunjungan && penerimaSemua.length > 0) {
      emailPending = true;
      const kodeKunjungan = tamu.kodeKunjungan;
      void kirimPenolakan(penerimaSemua, {
        kodeKunjungan,
        alasan: (alasan ?? "").trim() || "Tidak ada alasan yang dicantumkan.",
        karyawanDituju: tamu.karyawanDituju ?? "-",
        tanggalKunjungan: tamu.tanggalKunjungan ?? tamu.waktuCheckIn ?? "",
      })
        .then((hasil) => {
          if (hasil.gagal.length > 0) {
            console.warn("[tamu:PATCH] email penolakan gagal:", hasil.gagal);
          } else {
            console.log(`[tamu:PATCH] email penolakan terkirim (${hasil.terkirim}) untuk ${kodeKunjungan}`);
          }
        })
        .catch((e) => console.warn("[tamu:PATCH] pengiriman email penolakan error:", e));
    }

    return NextResponse.json({
      ok: true,
      message: disetujui ? "Kunjungan disetujui." : "Kunjungan ditolak.",
      statusAkses: disetujui ? "DISETUJUI" : "DITOLAK",
      emailTerkirim: 0,
      emailPending,
    });
  } catch (e) {
    return responsError(e);
  }
}
