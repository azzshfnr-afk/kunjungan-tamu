/**
 * POST /api/assistant/chat — AI Assistant untuk tamu (RAG + LLM + prompt engineering).
 *
 * Pembagian peran, sesuai rancangan modul:
 *   RAG                — mengambil potongan Knowledge Base yang relevan sebagai konteks
 *   LLM                — memahami pertanyaan dan menyusun jawaban berbahasa alami
 *   Prompt engineering — mengunci instruksi, konteks, dan format jawaban
 *
 * Dua hal yang dijaga di lapisan ini:
 *
 *  1. PRIVASI. Yang dikirim ke browser hanya `jawaban`. Judul dan topik chunk
 *     berhenti di backend, masuk ke log, tidak pernah sampai ke tamu. Selain
 *     itu `peran` penanya ditentukan DI SERVER dari sesi, bukan dari body
 *     permintaan — kalau peran bisa dikirim klien, tamu tinggal menuliskan
 *     "KARYAWAN" untuk membuka chunk internal.
 *
 *  2. PEMBATASAN LAJU. Endpoint ini satu-satunya yang terbuka untuk publik dan
 *     memanggil LLM, jadi paling mahal kalau disalahgunakan.
 */

import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { tanyaAsisten, AiServiceError } from "@/lib/ai-client";
import { ipPemanggil, lewatiBatasLaju } from "@/lib/auth-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PANJANG_PERTANYAAN_MAKS = 500;
const JUMLAH_RIWAYAT_DIPAKAI = 6; // 3 pasang tanya-jawab terakhir

export async function POST(request: Request) {
  const ip = ipPemanggil(request);

  // 20 pertanyaan per 5 menit per IP — longgar untuk tamu yang sedang bertanya,
  // cukup rapat untuk mencegah penyalahgunaan.
  if (!lewatiBatasLaju(`chat:${ip}`, 20, 5 * 60_000)) {
    return NextResponse.json(
      {
        ok: false,
        message: "Terlalu banyak pertanyaan dalam waktu singkat. Mohon tunggu beberapa menit.",
      },
      { status: 429 }
    );
  }

  let pertanyaan: string;
  let sesiId: string;

  try {
    const body = await request.json();
    pertanyaan = String((body as { pertanyaan?: unknown }).pertanyaan ?? "").trim();
    sesiId = String((body as { sesiId?: unknown }).sesiId ?? "").trim();

    if (!pertanyaan) {
      return NextResponse.json({ ok: false, message: "Pertanyaan tidak boleh kosong." }, { status: 400 });
    }
    if (pertanyaan.length > PANJANG_PERTANYAAN_MAKS) {
      return NextResponse.json(
        {
          ok: false,
          message: `Pertanyaan terlalu panjang (maksimal ${PANJANG_PERTANYAAN_MAKS} karakter).`,
        },
        { status: 400 }
      );
    }
  } catch {
    return NextResponse.json({ ok: false, message: "Format permintaan tidak dikenali." }, { status: 400 });
  }

  // ── Peran ditentukan di server. Chatbot di halaman publik selalu "TAMU". ──
  // TODO(integrasi): kalau nanti asisten dipakai juga di dashboard karyawan,
  // baca sesi di sini (pastikanBerwenang dengan mode opsional) dan naikkan
  // peran berdasarkan hasilnya — jangan dari body permintaan.
  const peran: "TAMU" | "KARYAWAN" | "PETUGAS" = "TAMU";

  // ── Sesi & riwayat ──
  let sesi = sesiId
    ? await prisma.sesiChat.findUnique({
        where: { id: sesiId },
        select: { id: true, peran: true },
      })
    : null;

  if (!sesi) {
    sesi = await prisma.sesiChat.create({
      data: { id: randomUUID(), peran },
      select: { id: true, peran: true },
    });
  }

  const riwayatDb = await prisma.pesanChat.findMany({
    where: { sesiId: sesi.id },
    orderBy: { createdAt: "desc" },
    take: JUMLAH_RIWAYAT_DIPAKAI,
    select: { dariTamu: true, isi: true },
  });
  const riwayat = riwayatDb.reverse().map((p) => ({ dariTamu: p.dariTamu, isi: p.isi }));

  // Simpan pertanyaan lebih dulu, supaya pertanyaan yang gagal dijawab pun
  // tetap terekam — berguna untuk menemukan celah Knowledge Base.
  await prisma.pesanChat
    .create({ data: { sesiId: sesi.id, dariTamu: true, isi: pertanyaan } })
    .catch((e) => console.error("[assistant] gagal menyimpan pertanyaan:", e));

  // ── Panggil AI service ──
  let hasil;
  try {
    hasil = await tanyaAsisten({ pertanyaan, peran, riwayat });
  } catch (e) {
    if (e instanceof AiServiceError) {
      console.error("[assistant] AI service gagal:", e.kode, e.message);
      const pesanJatuhTempo =
        e.kode === "TIMEOUT"
          ? "Maaf, jawaban membutuhkan waktu lebih lama dari biasanya. Mohon coba lagi."
          : "Maaf, layanan asisten sedang tidak tersedia. Untuk pertanyaan mendesak, silakan hubungi petugas resepsionis.";

      await prisma.pesanChat
        .create({
          data: { sesiId: sesi.id, dariTamu: false, isi: pesanJatuhTempo, ditolak: true },
        })
        .catch(() => undefined);

      return NextResponse.json(
        { ok: false, sesiId: sesi.id, jawaban: pesanJatuhTempo, kode: "AI_TIDAK_TERSEDIA" },
        { status: 503 }
      );
    }
    throw e;
  }

  // Simpan jawaban + chunk rujukan. chunkRujukan HANYA untuk backend.
  await prisma.pesanChat
    .create({
      data: {
        sesiId: sesi.id,
        dariTamu: false,
        isi: hasil.jawaban,
        chunkRujukan: hasil.chunkDipakai as object,
        ditolak: hasil.ditolak,
        latencyMs: hasil.latencyMs,
      },
    })
    .catch((e) => console.error("[assistant] gagal menyimpan jawaban:", e));

  // Perhatikan: hasil.chunkDipakai TIDAK disertakan dalam respons.
  return NextResponse.json({
    ok: true,
    sesiId: sesi.id,
    jawaban: hasil.jawaban,
    latencyMs: hasil.latencyMs,
  });
}

/**
 * GET /api/assistant/chat?sesiId=... — muat ulang riwayat percakapan
 * ketika tamu me-refresh halaman.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const sesiId = searchParams.get("sesiId");
  if (!sesiId) {
    return NextResponse.json({ ok: false, message: "Parameter sesiId wajib." }, { status: 400 });
  }

  const pesan = await prisma.pesanChat.findMany({
    where: { sesiId },
    orderBy: { createdAt: "asc" },
    take: 100,
    // chunkRujukan sengaja tidak di-select: data internal tidak pernah
    // dikirim ke tamu, termasuk saat memuat ulang riwayat.
    select: { dariTamu: true, isi: true, createdAt: true },
  });

  return NextResponse.json({ ok: true, sesiId, pesan });
}
