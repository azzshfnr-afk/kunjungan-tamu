/** Kelola akun admin departemen & super admin (super admin). Dijaga peran ADMIN. */
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { pastikanBerwenang, responsError } from "@/lib/auth-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ROLE_SAH = new Set(["ADMIN", "SUPER_ADMIN"]);

export async function GET(request: Request) {
  try {
    await pastikanBerwenang(request, ["SUPER_ADMIN"]);
    const data = await prisma.adminDepartemen.findMany({
      orderBy: [{ role: "desc" }, { username: "asc" }],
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
    const username = String((body as { username?: unknown }).username ?? "").trim().toLowerCase();
    const nama = String((body as { nama?: unknown }).nama ?? "").trim();
    const email = String((body as { email?: unknown }).email ?? "").trim() || null;
    const role = String((body as { role?: unknown }).role ?? "ADMIN").trim().toUpperCase();
    const departemenIdRaw = (body as { departemenId?: unknown }).departemenId;
    const departemenId =
      departemenIdRaw == null || departemenIdRaw === "" ? null : Number(departemenIdRaw);

    if (!username || !nama) {
      return NextResponse.json({ ok: false, message: "Username & nama wajib diisi." }, { status: 400 });
    }
    if (!ROLE_SAH.has(role)) {
      return NextResponse.json({ ok: false, message: "Role harus ADMIN atau SUPER_ADMIN." }, { status: 400 });
    }
    if (departemenId !== null && !Number.isFinite(departemenId)) {
      return NextResponse.json({ ok: false, message: "departemenId tidak valid." }, { status: 400 });
    }

    const dibuat = await prisma.adminDepartemen.create({
      data: { username, nama, email, role, departemenId: role === "SUPER_ADMIN" ? null : departemenId },
    });
    return NextResponse.json({ ok: true, data: dibuat }, { status: 201 });
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") {
      return NextResponse.json({ ok: false, message: "Username sudah terdaftar." }, { status: 409 });
    }
    return responsError(e);
  }
}
