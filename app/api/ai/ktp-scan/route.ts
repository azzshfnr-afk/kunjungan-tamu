/**
 * POST /api/ai/ktp-scan
 *
 * Modul YOLOv10n (deteksi + crop e-KTP) → PaddleOCR (Nama & NIK).
 *
 * Dipanggil dari frontend SAAT TAMU MENGUNGGAH FOTO KTP, bukan saat submit.
 * Dua alasan: tamu bisa langsung melihat hasil auto-fill dan mengoreksinya
 * sebelum lanjut, dan badge "KTP Terdeteksi" di formulir akhirnya memantulkan
 * respons nyata model, bukan nilai hardcoded.
 *
 * Yang dikembalikan hanya hasil pembacaan dan sebuah `scanId`. Berkas asli
 * dan crop disimpan di server (di luar /public), lalu `scanId` dikirim lagi
 * saat submit sehingga koreksi tamu bisa dibandingkan dengan bacaan model —
 * itulah bahan ukur akurasi OCR di lapangan untuk Bab IV.
 */

import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { scanKtp, AiServiceError, type Berkas } from "@/lib/ai-client";
import { ambilGambarDariForm, simpanBerkas, simpanBase64 } from "@/lib/storage";
import { validasiNik, bersihkanNik } from "@/lib/nik";
import { ipPemanggil, lewatiBatasLaju } from "@/lib/auth-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  // Endpoint ini memanggil dua model sekaligus, jadi dibatasi lajunya agar
  // satu klien tidak menghabiskan kapasitas AI service.
  if (!lewatiBatasLaju(`ktp:${ipPemanggil(request)}`, 12, 60_000)) {
    return NextResponse.json(
      { ok: false, message: "Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi." },
      { status: 429 }
    );
  }

  let berkas: Berkas;
  try {
    const formData = await request.formData();
    const gambar = await ambilGambarDariForm(formData, "ktp");
    if (!gambar) {
      return NextResponse.json(
        { ok: false, message: "Berkas foto KTP tidak ditemukan pada field 'ktp'." },
        { status: 400 }
      );
    }
    berkas = gambar;
  } catch (e) {
    return NextResponse.json({ ok: false, message: (e as Error).message }, { status: 400 });
  }

  // ── Panggil AI service ──
  let hasil;
  try {
    hasil = await scanKtp(berkas);
  } catch (e) {
    if (e instanceof AiServiceError) {
      console.error("[ktp-scan] AI service gagal:", e.kode, e.message);
      // Kegagalan di sini TIDAK boleh menghentikan registrasi: tamu masih
      // bisa mengisi Nama & NIK secara manual. Statusnya dibedakan agar
      // frontend bisa menampilkan pesan yang tepat.
      return NextResponse.json(
        {
          ok: false,
          kode: "LAYANAN_TIDAK_TERSEDIA",
          message:
            "Pembacaan otomatis KTP sedang tidak tersedia. Silakan isi Nama dan NIK secara manual.",
        },
        { status: 503 }
      );
    }
    throw e;
  }

  if (!hasil.ok) {
    return NextResponse.json(
      {
        ok: false,
        kode: "KTP_TIDAK_TERDETEKSI",
        message: hasil.alasan ?? "e-KTP tidak terdeteksi pada gambar. Pastikan kartu terlihat penuh dan tidak terpotong.",
      },
      { status: 422 }
    );
  }

  // ── Simpan berkas di luar /public ──
  const scanId = randomUUID();
  let fotoAsliPath: string | null = null;
  let fotoCropPath: string | null = null;
  try {
    fotoAsliPath = await simpanBerkas("ktp-asli", berkas.buffer, berkas.namaBerkas, berkas.tipeMime);
    if (hasil.cropB64) {
      fotoCropPath = await simpanBase64("ktp-crop", hasil.cropB64);
    }
  } catch (e) {
    // Gagal menyimpan berkas bukan alasan membuang hasil OCR yang sudah ada.
    console.error("[ktp-scan] gagal menyimpan berkas:", e);
  }

  // ── Cross-check NIK: menangkap sebagian salah baca tanpa model tambahan ──
  const nikBersih = bersihkanNik(hasil.nik);
  const cekNik = validasiNik(nikBersih);

  // Ambang kepercayaan diambil dari environment agar bisa dicantumkan di
  // Bab III sebagai bagian konfigurasi final, bukan tersembunyi di kode.
  const ambangOcr = Number(process.env.OCR_CONF_MIN ?? "0.80");
  const nikMeyakinkan = cekNik.valid && (hasil.confNik ?? 0) >= ambangOcr;
  const namaMeyakinkan = Boolean(hasil.nama) && (hasil.confNama ?? 0) >= ambangOcr;

  try {
    await prisma.hasilOcrKtp.create({
      data: {
        id: scanId,
        namaOcr: hasil.nama,
        nikOcr: nikBersih || null,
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
  } catch (e) {
    console.error("[ktp-scan] gagal menyimpan jejak OCR:", e);
    // Tetap balas ke tamu — auto-fill lebih penting daripada jejak audit.
  }

  return NextResponse.json({
    ok: true,
    scanId,
    nama: hasil.nama,
    nik: nikBersih || null,
    confNama: hasil.confNama,
    confNik: hasil.confNik,
    skorDeteksi: hasil.skorDeteksi,
    /** Dipakai frontend untuk memilih warna badge. */
    namaMeyakinkan,
    nikMeyakinkan,
    /** Pesan yang bisa ditampilkan apa adanya kepada tamu. */
    catatan: !cekNik.valid && nikBersih
      ? `NIK terbaca "${nikBersih}" tetapi strukturnya tidak wajar (${cekNik.masalah.join("; ")}). Mohon periksa kembali.`
      : null,
    perluPeriksaManual: !namaMeyakinkan || !nikMeyakinkan,
    latencyMs: hasil.latencyMs,
  });
}
