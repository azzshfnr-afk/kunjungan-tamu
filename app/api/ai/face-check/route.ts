/**
 * POST /api/ai/face-check
 *
 * Modul InsightFace/ArcFace (buffalo_l) — face enrollment.
 *
 * Dipanggil saat tamu mengunggah selfie di formulir. Tugasnya dua:
 *
 *  1. Menjalankan quality gate SEBELUM data masuk. Satu embedding berkualitas
 *     rendah yang lolos ke database akan merusak akurasi gate selama berbulan-
 *     bulan dan sulit dilacak, jadi lebih baik ditolak di sini dengan alasan
 *     yang bisa ditindaklanjuti tamu ("wajah terlalu kecil", "terdeteksi lebih
 *     dari satu wajah").
 *
 *  2. Menitipkan embedding di tabel WajahPending dan mengembalikan `faceId`
 *     saja. Browser tidak pernah memegang data biometrik — ia hanya menyimpan
 *     UUID yang dikirim ulang saat submit, lalu ditautkan ke identitas tamu.
 */

import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { embedWajah, b64KeBuffer, AiServiceError, type Berkas } from "@/lib/ai-client";
import { ambilGambarDariForm, simpanBerkas } from "@/lib/storage";
import { ipPemanggil, lewatiBatasLaju } from "@/lib/auth-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!lewatiBatasLaju(`face:${ipPemanggil(request)}`, 12, 60_000)) {
    return NextResponse.json(
      { ok: false, message: "Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi." },
      { status: 429 }
    );
  }

  let berkas: Berkas;
  try {
    const formData = await request.formData();
    const gambar = await ambilGambarDariForm(formData, "selfie");
    if (!gambar) {
      return NextResponse.json(
        { ok: false, message: "Berkas selfie tidak ditemukan pada field 'selfie'." },
        { status: 400 }
      );
    }
    berkas = gambar;
  } catch (e) {
    return NextResponse.json({ ok: false, message: (e as Error).message }, { status: 400 });
  }

  let hasil;
  try {
    hasil = await embedWajah(berkas);
  } catch (e) {
    if (e instanceof AiServiceError) {
      console.error("[face-check] AI service gagal:", e.kode, e.message);
      // Berbeda dari OCR: tanpa embedding, tamu tidak bisa melewati gate
      // secara biometrik. Jadi registrasi tidak boleh diteruskan seolah
      // enrollment berhasil — frontend harus menahan tombol lanjut.
      return NextResponse.json(
        {
          ok: false,
          kode: "LAYANAN_TIDAK_TERSEDIA",
          message:
            "Layanan pendaftaran wajah sedang tidak tersedia. Silakan coba beberapa saat lagi.",
        },
        { status: 503 }
      );
    }
    throw e;
  }

  if (!hasil.ok || !hasil.embeddingB64) {
    return NextResponse.json(
      {
        ok: false,
        kode: "WAJAH_TIDAK_MEMENUHI_SYARAT",
        message: hasil.alasan ?? "Wajah tidak terdeteksi dengan jelas. Mohon ambil ulang foto.",
      },
      { status: 422 }
    );
  }

  const faceId = randomUUID();

  let fotoPath: string | null = null;
  try {
    // Foto selfie disimpan agar petugas bisa membandingkan secara visual saat
    // terjadi manual override. Kebijakan retensinya perlu ditetapkan di
    // dokumen privasi — foto wajah adalah data pribadi spesifik.
    fotoPath = await simpanBerkas("wajah", berkas.buffer, berkas.namaBerkas, berkas.tipeMime);
  } catch (e) {
    console.error("[face-check] gagal menyimpan foto selfie:", e);
  }

  try {
    await prisma.wajahPending.create({
      data: {
        id: faceId,
        embedding: b64KeBuffer(hasil.embeddingB64),
        dimensi: hasil.dimensi,
        modelVersi: hasil.modelVersi,
        kualitas: hasil.kualitas,
        fotoPath,
      },
    });
  } catch (e) {
    console.error("[face-check] gagal menyimpan WajahPending:", e);
    return NextResponse.json(
      { ok: false, message: "Gagal menyimpan data wajah. Mohon coba lagi." },
      { status: 500 }
    );
  }

  // Embedding TIDAK ikut dikirim ke browser.
  return NextResponse.json({
    ok: true,
    faceId,
    kualitas: hasil.kualitas,
    modelVersi: hasil.modelVersi,
    latencyMs: hasil.latencyMs,
    message: "Wajah terdeteksi dan siap didaftarkan.",
  });
}

/**
 * DELETE /api/ai/face-check?id=...
 * Dipakai ketika tamu mengganti foto selfie sebelum submit, supaya
 * embedding yang tidak terpakai tidak menumpuk.
 */
export async function DELETE(request: Request) {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ ok: false, message: "Parameter id wajib." }, { status: 400 });
  }
  try {
    await prisma.wajahPending.deleteMany({ where: { id, dipakai: false } });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[face-check] gagal menghapus WajahPending:", e);
    return NextResponse.json({ ok: false, message: "Gagal menghapus." }, { status: 500 });
  }
}
