/**
 * Kelola Departemen (super admin). Dijaga peran ADMIN (dashboard admin = tier
 * tertinggi). GET: semua departemen (termasuk nonaktif). POST: buat baru.
 */
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { pastikanBerwenang, responsError } from "@/lib/auth-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await pastikanBerwenang(request, ["SUPER_ADMIN"]);
    const data = await prisma.departemen.findMany({
      orderBy: { nama: "asc" },
      include: { _count: { select: { admin: true } } },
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
    const gedung = String((body as { gedung?: unknown }).gedung ?? "").trim();
    const aktif = (body as { aktif?: unknown }).aktif;
    if (!nama || !gedung) {
      return NextResponse.json({ ok: false, message: "Nama & gedung wajib diisi." }, { status: 400 });
    }
    const dibuat = await prisma.departemen.create({
      data: { nama, gedung, aktif: typeof aktif === "boolean" ? aktif : true },
    });
    return NextResponse.json({ ok: true, data: dibuat }, { status: 201 });
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") {
      return NextResponse.json({ ok: false, message: "Nama departemen sudah ada." }, { status: 409 });
    }
    return responsError(e);
  }
}
