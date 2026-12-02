/** Ubah / hapus satu Karyawan (super admin). */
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
    const data: { nama?: string; jabatan?: string | null; aktif?: boolean; departemenId?: number | null } = {};
    if (typeof (body as { nama?: unknown }).nama === "string") data.nama = (body as { nama: string }).nama.trim();
    if (typeof (body as { jabatan?: unknown }).jabatan === "string") data.jabatan = (body as { jabatan: string }).jabatan.trim() || null;
    if (typeof (body as { aktif?: unknown }).aktif === "boolean") data.aktif = (body as { aktif: boolean }).aktif;
    const depRaw = (body as { departemenId?: unknown }).departemenId;
    if (depRaw !== undefined) {
      data.departemenId = depRaw === null || depRaw === "" ? null : Number(depRaw);
      if (data.departemenId !== null && !Number.isFinite(data.departemenId)) {
        return NextResponse.json({ ok: false, message: "departemenId tidak valid." }, { status: 400 });
      }
    }
    if (Object.keys(data).length === 0) {
      return NextResponse.json({ ok: false, message: "Tidak ada perubahan." }, { status: 400 });
    }
    const diubah = await prisma.karyawan.update({ where: { id }, data });
    return NextResponse.json({ ok: true, data: diubah });
  } catch (e) {
    if ((e as { code?: string }).code === "P2025") {
      return NextResponse.json({ ok: false, message: "Karyawan tidak ditemukan." }, { status: 404 });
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
    await prisma.karyawan.delete({ where: { id } });
    return NextResponse.json({ ok: true, message: "Karyawan dihapus." });
  } catch (e) {
    if ((e as { code?: string }).code === "P2025") {
      return NextResponse.json({ ok: false, message: "Karyawan tidak ditemukan." }, { status: 404 });
    }
    return responsError(e);
  }
}
