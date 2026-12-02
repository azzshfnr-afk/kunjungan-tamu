/**
 * POST /api/gate/grant — FASE 2 gate dua-layar (panel PETUGAS).
 *
 *   { pendingId, aksi?: "BERI" | "TOLAK" }
 *
 * "BERI": naikkan status tamu sesuai mesin lima-gate + tulis GateEvent(DITERIMA)
 *         + LogTracking, lalu tandai pending DISETUJUI. Hanya boleh bila hasil
 *         kiosk cocok. "TOLAK": tandai pending DITOLAK tanpa menyentuh status.
 *
 * Cegah dobel-grant tiga lapis:
 *   1. Kunci baris pending: updateMany {status: MENUNGGU} → count 0 berarti sudah
 *      diproses petugas lain.
 *   2. Cek ulang jendela waktu (bisa kedaluwarsa selama menunggu).
 *   3. Cek ulang transisi status (tamu bisa sudah maju karena pending lain).
 */

import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { pastikanBerwenang, responsError } from "@/lib/auth-guard";
import {
  TRANSISI,
  JENDELA_DUPLIKAT_MS,
  cekJendelaTiket,
  labelLama,
  labelStatusLama,
} from "@/lib/gate-core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let sesi;
  try {
    sesi = await pastikanBerwenang(request, ["PETUGAS", "ADMIN"]);
  } catch (e) {
    return responsError(e);
  }

  const mulai = Date.now();
  let body: { pendingId?: number | string; aksi?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, message: "Body tidak valid." }, { status: 400 });
  }

  const pendingId = Number(body.pendingId);
  if (!Number.isFinite(pendingId)) {
    return NextResponse.json({ ok: false, message: "pendingId wajib diisi." }, { status: 400 });
  }
  const aksi = body.aksi === "TOLAK" ? "TOLAK" : "BERI";

  const pending = await prisma.gatePending.findUnique({ where: { id: pendingId } });
  if (!pending) {
    return NextResponse.json({ ok: false, message: "Data pending tidak ditemukan." }, { status: 404 });
  }
  if (pending.status !== "MENUNGGU") {
    return NextResponse.json(
      { ok: false, message: `Verifikasi ini sudah diproses (${pending.status}).` },
      { status: 409 }
    );
  }

  // ── TOLAK: cukup tandai, tidak menyentuh status tamu ─────────────────────────
  if (aksi === "TOLAK") {
    const dikunci = await prisma.gatePending.updateMany({
      where: { id: pendingId, status: "MENUNGGU" },
      data: { status: "DITOLAK", diprosesOleh: sesi.nama, diprosesPada: new Date() },
    });
    if (dikunci.count === 0) {
      return NextResponse.json({ ok: false, message: "Verifikasi sudah diproses petugas lain." }, { status: 409 });
    }
    return NextResponse.json({ ok: true, message: "Verifikasi ditolak." });
  }

  // ── BERI AKSES ───────────────────────────────────────────────────────────────
  if (!pending.cocok) {
    return NextResponse.json(
      { ok: false, message: "Tidak bisa memberi akses: wajah tidak cocok. Minta tamu verifikasi ulang." },
      { status: 409 }
    );
  }

  const aturan = TRANSISI[pending.gate];

  try {
    const hasil = await prisma.$transaction(async (tx) => {
      // Lapis 1: kunci baris pending.
      const dikunci = await tx.gatePending.updateMany({
        where: { id: pendingId, status: "MENUNGGU" },
        data: { status: "DISETUJUI", diprosesOleh: sesi.nama, diprosesPada: new Date() },
      });
      if (dikunci.count === 0) {
        return { konflik: "Verifikasi sudah diproses petugas lain." as string };
      }

      const tamu = await tx.tamu.findUnique({
        where: { id: pending.tamuId },
        select: {
          id: true,
          namaTamu: true,
          statusAkses: true,
          gedungTujuan: true,
          karyawanDituju: true,
          tanggalKunjungan: true,
          waktuCheckOut: true,
        },
      });
      if (!tamu) return { konflik: "Data kunjungan tidak ditemukan." };

      // Lapis 2: jendela waktu (per-Tamu/tiket) bisa kedaluwarsa selama menunggu.
      const jendela = cekJendelaTiket({
        tanggalKunjungan: tamu.tanggalKunjungan,
        waktuCheckOut: tamu.waktuCheckOut,
      });
      if (!jendela.ok) return { konflik: jendela.message };

      // Status & nama PESERTA (ketua → Tamu; anggota → baris AnggotaRombongan).
      const anggotaId = pending.anggotaRombonganId; // null = ketua
      let statusPeserta = tamu.statusAkses;
      let namaPeserta = pending.identitasNama ?? tamu.namaTamu;
      if (anggotaId != null) {
        const ang = await tx.anggotaRombongan.findUnique({
          where: { id: anggotaId },
          select: { statusAkses: true, nama: true },
        });
        if (!ang) return { konflik: "Data peserta rombongan tidak ditemukan." };
        statusPeserta = ang.statusAkses;
        namaPeserta = pending.identitasNama ?? ang.nama;
      }

      // Lapis 3: transisi harus masih sah UNTUK PESERTA ITU.
      if (!aturan.dari.includes(statusPeserta)) {
        const pesan =
          statusPeserta === "SELESAI"
            ? "Peserta ini sudah check-out."
            : `Status ${namaPeserta} (${statusPeserta}) tidak bisa masuk ${aturan.label}.`;
        return { konflik: pesan };
      }

      const latencyMs = Date.now() - mulai;

      // Naikkan status peserta yang bersangkutan saja.
      if (anggotaId == null) {
        await tx.tamu.update({
          where: { id: tamu.id },
          data: {
            statusAkses: aturan.ke,
            statusKunjungan: labelLama(pending.gate),
            status: labelStatusLama(aturan.ke),
            ...(pending.gate === "GATE_UTAMA" ? { aktualCheckIn: new Date() } : {}),
            ...(pending.gate === "CHECK_OUT" ? { aktualCheckOut: new Date(), aksesAktif: "" } : {}),
          },
        });
      } else {
        await tx.anggotaRombongan.update({
          where: { id: anggotaId },
          data: { statusAkses: aturan.ke },
        });
      }

      const ev = await tx.gateEvent.create({
        data: {
          tamuId: tamu.id,
          anggotaRombonganId: anggotaId,
          gate: pending.gate,
          metode: pending.metode,
          hasil: "DITERIMA",
          skor: pending.skor,
          ambang: pending.ambang,
          modelVersi: pending.modelVersi,
          latencyMs,
          petugas: sesi.nama,
          catatan: "Diberi akses via panel petugas (dua-layar)",
        },
        select: { id: true },
      });

      await tx.gatePending.update({
        where: { id: pendingId },
        data: { gateEventId: ev.id },
      });

      await tx.logTracking.create({
        data: {
          tamuId: tamu.id,
          anggotaRombonganId: anggotaId,
          lokasiTap: aturan.label,
          jenisTap: pending.gate === "CHECK_OUT" ? "OUT / FACE" : "IN / FACE",
          kartuNfcId: null,
        },
      });

      // Catatan desain (per-peserta): check-out satu orang HANYA menandai orang
      // itu SELESAI — tidak menyentuh peserta lain. "Kunjungan selesai sebagai
      // keseluruhan" bersifat TURUNAN (semua peserta SELESAI) dan dihitung saat
      // baca (GET /api/tamu, cek-kunjungan), bukan disimpan di Tamu.statusAkses.
      // Tamu.statusAkses kini hanya status pribadi ketua.

      return {
        ok: true as const,
        nama: namaPeserta,
        statusAkses: aturan.ke,
        gateLabel: aturan.label,
        tujuan: { gedung: tamu.gedungTujuan, karyawan: tamu.karyawanDituju },
      };
    });

    if ("konflik" in hasil) {
      return NextResponse.json({ ok: false, message: hasil.konflik }, { status: 409 });
    }

    return NextResponse.json({
      ...hasil,
      message: `${hasil.nama} diberi akses di ${hasil.gateLabel}.`,
      // Jendela anti-duplikat diinfokan agar panel bisa menahan klik beruntun.
      jendelaDuplikatMs: JENDELA_DUPLIKAT_MS,
    });
  } catch (e) {
    console.error("[gate:grant] error:", e);
    return NextResponse.json({ ok: false, message: "Gagal memberi akses." }, { status: 500 });
  }
}
