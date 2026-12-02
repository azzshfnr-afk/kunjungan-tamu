/**
 * GET /api/gate/pending — daftar hasil verifikasi kiosk yang menunggu petugas.
 *
 *   ?gate=GATE_UTAMA   → daftar MENUNGGU untuk gate itu (panel petugas, polling)
 *   ?id=123            → status satu pending (dipakai kiosk untuk tahu kapan
 *                        petugas sudah membuka gerbang)
 *
 * Fase 2 gate dua-layar. Hanya petugas/admin.
 */

import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { pastikanBerwenang, responsError } from "@/lib/auth-guard";
import { GATE_SAH } from "@/lib/gate-core";
import type { GateLokasi } from "@prisma/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Pending lebih tua dari ini dianggap basi dan tidak ditampilkan. */
const UMUR_MAKS_MS = 5 * 60_000;

export async function GET(request: Request) {
  try {
    await pastikanBerwenang(request, ["PETUGAS", "ADMIN"]);
    const { searchParams } = new URL(request.url);

    // ── Mode kiosk: status satu pending ──
    const idParam = searchParams.get("id");
    if (idParam) {
      const id = Number(idParam);
      if (!Number.isFinite(id)) {
        return NextResponse.json({ ok: false, message: "id tidak valid." }, { status: 400 });
      }
      const p = await prisma.gatePending.findUnique({
        where: { id },
        select: { id: true, status: true, cocok: true, gate: true },
      });
      if (!p) return NextResponse.json({ ok: false, message: "Pending tidak ditemukan." }, { status: 404 });
      return NextResponse.json({ ok: true, data: p });
    }

    // ── Mode panel: daftar MENUNGGU ──
    const gateParam = searchParams.get("gate")?.toUpperCase();
    const gate = gateParam && GATE_SAH.has(gateParam) ? (gateParam as GateLokasi) : null;
    const batasWaktu = new Date(Date.now() - UMUR_MAKS_MS);

    const daftar = await prisma.gatePending.findMany({
      where: {
        status: "MENUNGGU",
        createdAt: { gte: batasWaktu },
        ...(gate ? { gate } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true,
        tamuId: true,
        anggotaRombonganId: true,
        gate: true,
        cocok: true,
        skor: true,
        ambang: true,
        namaTamu: true,
        identitasNama: true,
        createdAt: true,
        tamu: {
          select: {
            statusAkses: true,
            asalInstansi: true,
            gedungTujuan: true,
            karyawanDituju: true,
          },
        },
        anggotaRombongan: {
          select: { statusAkses: true, nama: true },
        },
      },
    });

    return NextResponse.json({
      ok: true,
      data: daftar.map((p) => {
        const jenis = p.anggotaRombonganId == null ? "ketua" : "anggota";
        // Status PESERTA yang menunggu (ketua → Tamu; anggota → barisnya).
        const statusPeserta =
          jenis === "ketua" ? p.tamu.statusAkses : p.anggotaRombongan?.statusAkses ?? p.tamu.statusAkses;
        const pesertaNama =
          p.identitasNama ?? (jenis === "anggota" ? p.anggotaRombongan?.nama ?? p.namaTamu : p.namaTamu);
        return {
          id: p.id,
          tamuId: p.tamuId,
          anggotaRombonganId: p.anggotaRombonganId,
          jenis,
          pesertaNama,
          gate: p.gate,
          cocok: p.cocok,
          skor: p.skor,
          ambang: p.ambang,
          namaTamu: p.namaTamu,
          identitasNama: p.identitasNama,
          createdAt: p.createdAt,
          statusAkses: p.tamu.statusAkses,
          statusPeserta,
          asalInstansi: p.tamu.asalInstansi,
          gedungTujuan: p.tamu.gedungTujuan,
          karyawanDituju: p.tamu.karyawanDituju,
        };
      }),
    });
  } catch (e) {
    return responsError(e);
  }
}
