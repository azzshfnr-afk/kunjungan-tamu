/** Kelola data Karyawan tujuan (super admin). */
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { pastikanBerwenang, responsError } from "@/lib/auth-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await pastikanBerwenang(request, ["SUPER_ADMIN"]);
    const data = await prisma.karyawan.findMany({
      orderBy: [{ nama: "asc" }],
      include: { departemen: { select: { id: true, nama: true } } },
    });
    return NextResponse.json({ ok: true, data });
  } catch (e) {
    return responsError(e);
  }
}

export async function POST(request: Request) {
  try {
    await pastikanBerwenang(request, ["SUPER_ADMIN"]);
    const body = await request.json().catch(() => ({}));
    const nama = String((body as { nama?: unknown }).nama ?? "").trim();
    const jabatan = String((body as { jabatan?: unknown }).jabatan ?? "").trim() || null;
    const depRaw = (body as { departemenId?: unknown }).departemenId;
    const departemenId = depRaw == null || depRaw === "" ? null : Number(depRaw);
    if (!nama) {
      return NextResponse.json({ ok: false, message: "Nama karyawan wajib diisi." }, { status: 400 });
    }
    if (departemenId !== null && !Number.isFinite(departemenId)) {
      return NextResponse.json({ ok: false, message: "departemenId tidak valid." }, { status: 400 });
    }
    const dibuat = await prisma.karyawan.create({ data: { nama, jabatan, departemenId } });
    return NextResponse.json({ ok: true, data: dibuat }, { status: 201 });
  } catch (e) {
    return responsError(e);
  }
}
