/**
 * GET /api/admin/audit — jejak audit (super admin).
 *
 * Sumber: LogTracking, yang sudah mencatat intervensi (PERPANJANGAN, UBAH_JADWAL,
 * BATAL, OVERRIDE, ubah email) + aktivitas gate (IN/OUT/FACE), lengkap dengan
 * nama aktor di dalam keterangan. Query: ?jenis=<jenisTap>&q=<cari>&limit=.
 */
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { pastikanBerwenang, responsError } from "@/lib/auth-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await pastikanBerwenang(request, ["SUPER_ADMIN"]);
    const { searchParams } = new URL(request.url);
    const jenis = searchParams.get("jenis")?.trim() || null;
    const q = searchParams.get("q")?.trim() || null;
    const limit = Math.min(Number(searchParams.get("limit") ?? "200"), 500);

    const rows = await prisma.logTracking.findMany({
      where: {
        ...(jenis ? { jenisTap: jenis } : {}),
        ...(q ? { lokasiTap: { contains: q } } : {}),
      },
      orderBy: { waktuTap: "desc" },
      take: limit,
      select: {
        id: true,
        waktuTap: true,
        lokasiTap: true,
        jenisTap: true,
        anggotaRombonganId: true,
        tamu: { select: { namaTamu: true, kodeKunjungan: true, departemen: true } },
      },
    });

    const data = rows.map((r) => ({
      id: r.id,
      waktu: r.waktuTap,
      jenis: r.jenisTap,
      keterangan: r.lokasiTap,
      tamu: r.tamu?.namaTamu ?? "—",
      kode: r.tamu?.kodeKunjungan ?? null,
      departemen: r.tamu?.departemen ?? null,
      peserta: r.anggotaRombonganId ? "Anggota" : "Tamu utama",
    }));

    // Daftar jenis unik untuk dropdown filter (dari data termuat).
    const jenisList = Array.from(new Set(data.map((d) => d.jenis))).sort();

    return NextResponse.json({ ok: true, data, jenisList });
  } catch (e) {
    return responsError(e);
  }
}
