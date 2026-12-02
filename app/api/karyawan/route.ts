/**
 * GET /api/karyawan[?departemen=Nama] — daftar karyawan AKTIF untuk dropdown
 * "Karyawan Dituju" di form registrasi (publik). Bila departemen diberikan,
 * disaring ke departemen itu. Bila tak ada data, form fallback ke input bebas.
 */
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const dep = searchParams.get("departemen")?.trim();
  try {
    const data = await prisma.karyawan.findMany({
      where: {
        aktif: true,
        ...(dep ? { departemen: { is: { nama: dep } } } : {}),
      },
      orderBy: { nama: "asc" },
      select: { id: true, nama: true, jabatan: true, departemen: { select: { nama: true } } },
    });
    return NextResponse.json({ ok: true, data });
  } catch (e) {
    console.warn("[karyawan] gagal baca DB:", e);
    return NextResponse.json({ ok: true, data: [] });
  }
}
