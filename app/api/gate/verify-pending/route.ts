/**
 * POST /api/gate/verify-pending — FASE 1 gate dua-layar (layar KIOSK TAMU).
 *
 * Memverifikasi wajah tamu TANPA menaikkan status dan TANPA memberi akses.
 * Hasilnya disimpan sebagai GatePending(MENUNGGU) agar muncul di panel petugas,
 * yang kemudian menekan "Beri Akses" (POST /api/gate/grant) untuk fase 2.
 *
 * Desain baru: tiap peserta (ketua maupun anggota rombongan) punya tiketToken
 * SENDIRI, jadi satu QR = satu orang. Verifikasi menjadi 1:1 terhadap identitas
 * pemilik token (ambang 0.42, tanpa margin) — galeri 1:N dalam tiket tidak lagi
 * dipakai di jalur ini.
 *
 * Alur satu-layar lama (POST /api/gate/verify) sengaja dibiarkan utuh sebagai
 * fallback — endpoint ini aditif, bukan pengganti.
 */

import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifikasiWajah, AiServiceError, type Berkas } from "@/lib/ai-client";
import { ambilGambarDariForm } from "@/lib/storage";
import { bentukTokenValid } from "@/lib/ticket";
import { pastikanBerwenang, responsError, TidakBerwenangError } from "@/lib/auth-guard";
import { TRANSISI, GATE_SAH, cekJendelaTiket, catatEvent, ambilPesertaDariTiket } from "@/lib/gate-core";
import { bacaKonfig, menitDariJam } from "@/lib/konfigurasi";
import type { GateLokasi } from "@prisma/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Log diagnostik hanya saat GATE_DEBUG=1 (lihat .env). */
const GATE_DEBUG = process.env.GATE_DEBUG === "1";

export async function POST(request: Request) {
  let sesiPetugas;
  try {
    sesiPetugas = await pastikanBerwenang(request, ["PETUGAS", "ADMIN"]);
  } catch (e) {
    return responsError(e);
  }

  const mulai = Date.now();

  // ── 1. Baca masukan ─────────────────────────────────────────────────────────
  let gate: GateLokasi;
  let tiketToken: string;
  let berkas: Berkas;
  try {
    const formData = await request.formData();

    const gateMentah = String(formData.get("gate") ?? "").toUpperCase();
    if (!GATE_SAH.has(gateMentah)) {
      return NextResponse.json(
        { ok: false, message: `Gate "${gateMentah}" tidak dikenal.` },
        { status: 400 }
      );
    }
    gate = gateMentah as GateLokasi;

    const tokenMentah = formData.get("tiketToken");
    if (!bentukTokenValid(tokenMentah)) {
      return NextResponse.json(
        { ok: false, message: "QR tiket tidak terbaca. Ulangi pemindaian QR." },
        { status: 400 }
      );
    }
    tiketToken = tokenMentah as string;

    const gambar = await ambilGambarDariForm(formData, "wajah");
    if (!gambar) {
      return NextResponse.json(
        { ok: false, message: "Foto wajah tidak ditemukan." },
        { status: 400 }
      );
    }
    berkas = gambar;
  } catch (e) {
    if (e instanceof TidakBerwenangError) return responsError(e);
    return NextResponse.json({ ok: false, message: (e as Error).message }, { status: 400 });
  }

  // ── 2. Resolusi pemilik tiket (ketua ATAU anggota) ───────────────────────────
  const peserta = await ambilPesertaDariTiket(tiketToken);
  if (!peserta) {
    return NextResponse.json(
      { ok: false, kode: "TIKET_TIDAK_DIKENAL", message: "QR tiket tidak dikenali." },
      { status: 404 }
    );
  }

  // ── 3. Jendela waktu KETAT (Tugas B) — pakai jadwal Tamu induk ───────────────
  const jendela = cekJendelaTiket({
    tanggalKunjungan: peserta.tanggalKunjungan,
    waktuCheckOut: peserta.waktuCheckOut,
  });
  if (!jendela.ok) {
    return NextResponse.json(
      { ok: false, cocok: false, kode: jendela.kode, message: jendela.message },
      { status: jendela.status }
    );
  }

  // ── 3b. Jam operasional (konfigurasi, opsional) — untuk gate masuk, bukan
  // check-out. Bila jam_operasional_mulai & selesai di-set, verifikasi masuk
  // ditolak di luar jam itu (zona Asia/Jakarta). Default kosong = tanpa batas. ──
  if (gate !== "CHECK_OUT") {
    const [mulaiStr, selesaiStr] = await Promise.all([
      bacaKonfig("jam_operasional_mulai", ""),
      bacaKonfig("jam_operasional_selesai", ""),
    ]);
    const mMulai = menitDariJam(mulaiStr);
    const mSelesai = menitDariJam(selesaiStr);
    if (mMulai != null && mSelesai != null) {
      const jamJkt = new Date().toLocaleTimeString("en-GB", {
        hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Jakarta",
      });
      const mSekarang = menitDariJam(jamJkt) ?? 0;
      if (mSekarang < mMulai || mSekarang > mSelesai) {
        return NextResponse.json(
          {
            ok: false,
            cocok: false,
            kode: "DILUAR_JAM_OPERASIONAL",
            message: `Di luar jam operasional check-in (${mulaiStr}–${selesaiStr} WIB).`,
          },
          { status: 409 }
        );
      }
    }
  }

  const aturan = TRANSISI[gate];

  // ── 4. Kandidat wajah pemilik token ──────────────────────────────────────────
  if (!peserta.kandidat) {
    return NextResponse.json(
      {
        ok: false,
        cocok: false,
        kode: "BELUM_ENROLL",
        message: "Peserta ini belum punya data wajah terdaftar. Hubungi petugas.",
      },
      { status: 409 }
    );
  }
  const kandidat = peserta.kandidat;
  const metode = "FACE_1TO1" as const;

  // ── 5. Verifikasi wajah 1:1 terhadap identitas pemilik token ─────────────────
  let cocok = false;
  let skor: number | null = null;
  let ambang: number | null = null;
  let modelVersi: string | null = null;

  try {
    const h = await verifikasiWajah({ berkas, embeddingB64: kandidat.embeddingB64 });
    skor = h.skor;
    ambang = h.ambang;
    modelVersi = h.modelVersi;
    // 1:1: cocok bila skor melewati ambang yang dilaporkan AI (0.42). Tanpa margin.
    cocok = h.cocok && skor != null && ambang != null && skor >= ambang;

    if (GATE_DEBUG) {
      console.log("[gate:verify-pending] DEBUG", {
        gate,
        metode,
        skor,
        ambang,
        cocok,
        jenis: kandidat.jenis,
        anggotaRombonganId: kandidat.anggotaRombonganId,
        nama: kandidat.nama,
      });
    }
  } catch (e) {
    if (e instanceof AiServiceError && e.perluFallbackManual) {
      await catatEvent({
        tamuId: peserta.tamuId,
        anggotaRombonganId: peserta.anggotaRombonganId,
        gate,
        metode,
        hasil: "GAGAL_TEKNIS",
        petugas: sesiPetugas.nama,
        catatan: `${e.kode}: ${e.message}`.slice(0, 500),
        latencyMs: Date.now() - mulai,
      });
      return NextResponse.json(
        {
          ok: false,
          cocok: false,
          kode: "AI_TIDAK_TERSEDIA",
          message: "Layanan verifikasi wajah tidak merespons. Hubungi petugas untuk verifikasi manual.",
        },
        { status: 503 }
      );
    }
    console.error("[gate:verify-pending] error:", e);
    return NextResponse.json({ ok: false, cocok: false, message: "Terjadi kesalahan saat verifikasi." }, { status: 500 });
  }

  const latencyMs = Date.now() - mulai;

  // ── 6a. Wajah TIDAK cocok ────────────────────────────────────────────────────
  if (!cocok) {
    await catatEvent({
      tamuId: peserta.tamuId,
      anggotaRombonganId: peserta.anggotaRombonganId,
      gate,
      metode,
      hasil: "DITOLAK",
      skor,
      ambang,
      modelVersi,
      petugas: sesiPetugas.nama,
      catatan: "Verifikasi kiosk: wajah tidak cocok",
      latencyMs,
    });
    return NextResponse.json({
      ok: true,
      cocok: false,
      skor,
      ambang,
      nama: null, // privasi: nama hanya saat cocok
      message: "Wajah tidak cocok dengan data terdaftar. Silakan ulangi dengan pencahayaan lebih baik.",
      latencyMs,
    });
  }

  // ── 6b. Transisi PER PESERTA (status pemilik token) ──────────────────────────
  const statusPeserta = peserta.statusPeserta;
  if (!aturan.dari.includes(statusPeserta)) {
    const pesan =
      statusPeserta === "MENUNGGU_PERSETUJUAN"
        ? "Kunjungan ini belum disetujui oleh karyawan yang dituju."
        : statusPeserta === "SELESAI"
          ? "Peserta ini sudah check-out."
          : `${kandidat.nama} belum melewati gate sebelumnya (status: ${statusPeserta}).`;
    return NextResponse.json(
      { ok: false, cocok: true, kode: "URUTAN_GATE_SALAH", nama: kandidat.nama, message: pesan },
      { status: 409 }
    );
  }

  // ── 6c. Simpan pending peserta; scan baru menggantikan pending peserta+gate ───
  const anggotaId = peserta.anggotaRombonganId; // null = ketua
  const pending = await prisma.$transaction(async (tx) => {
    await tx.gatePending.updateMany({
      where: { tamuId: peserta.tamuId, gate, anggotaRombonganId: anggotaId, status: "MENUNGGU" },
      data: { status: "KEDALUWARSA" },
    });
    return tx.gatePending.create({
      data: {
        tamuId: peserta.tamuId,
        anggotaRombonganId: anggotaId,
        gate,
        metode,
        cocok: true,
        skor,
        ambang,
        modelVersi,
        namaTamu: peserta.namaTamu,
        identitasNama: kandidat.nama,
        status: "MENUNGGU",
      },
      select: { id: true },
    });
  });

  return NextResponse.json({
    ok: true,
    cocok: true,
    pendingId: pending.id,
    skor,
    ambang,
    nama: kandidat.nama, // privasi: nama peserta hanya saat cocok
    message: "Wajah terverifikasi. Menunggu petugas membuka gerbang.",
    latencyMs,
  });
}
