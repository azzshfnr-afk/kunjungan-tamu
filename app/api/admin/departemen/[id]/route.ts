/** Ubah / hapus satu Departemen (super admin). */
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { pastikanBerwenang, responsError } from "@/lib/auth-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await pastikanBerwenang(request, ["SUPER_ADMIN"]);
    const id = Number((await params).id);
    if (!Number.isFinite(id)) {
      return NextResponse.json({ ok: false, message: "ID tidak valid." }, { status: 400 });
    }
    const body = await request.json().catch(() => ({}));
    const data: { nama?: string; gedung?: string; aktif?: boolean } = {};
    if (typeof (body as { nama?: unknown }).nama === "string") data.nama = (body as { nama: string }).nama.trim();
    if (typeof (body as { gedung?: unknown }).gedung === "string") data.gedung = (body as { gedung: string }).gedung.trim();
    if (typeof (body as { aktif?: unknown }).aktif === "boolean") data.aktif = (body as { aktif: boolean }).aktif;
    if (Object.keys(data).length === 0) {
      return NextResponse.json({ ok: false, message: "Tidak ada perubahan." }, { status: 400 });
    }
    const diubah = await prisma.departemen.update({ where: { id }, data });
    return NextResponse.json({ ok: true, data: diubah });
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") {
      return NextResponse.json({ ok: false, message: "Nama departemen sudah ada." }, { status: 409 });
    }
    if ((e as { code?: string }).code === "P2025") {
      return NextResponse.json({ ok: false, message: "Departemen tidak ditemukan." }, { status: 404 });
    }
    return responsError(e);
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await pastikanBerwenang(request, ["SUPER_ADMIN"]);
    const id = Number((await params).id);
    if (!Number.isFinite(id)) {
      return NextResponse.json({ ok: false, message: "ID tidak valid." }, { status: 400 });
    }
    // Admin yang tertaut akan di-set departemenId NULL (onDelete: SetNull).
    await prisma.departemen.delete({ where: { id } });
    return NextResponse.json({ ok: true, message: "Departemen dihapus." });
  } catch (e) {
    if ((e as { code?: string }).code === "P2025") {
      return NextResponse.json({ ok: false, message: "Departemen tidak ditemukan." }, { status: 404 });
    }
    return responsError(e);
  }
}
