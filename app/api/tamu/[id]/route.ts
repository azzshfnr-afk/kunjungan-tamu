/**
 * /api/tamu/[id] — hanya DELETE.
 *
 * Handler PATCH yang lama (set `status: "Diterima"|"Ditolak"` tanpa auth,
 * tanpa menyentuh enum `statusAkses`, tanpa email) sudah dipensiunkan.
 * Persetujuan sekarang satu jalur: PATCH /api/tamu  body
 *   { idTamu, aksi: "SETUJUI"|"TOLAK", alasan? }
 * yang menyentuh statusAkses, mengisi EvaluasiDss.keputusanKaryawan, dan
 * mengirim email keputusan (tiket+QR untuk SETUJUI, penolakan untuk TOLAK).
 */

import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function DELETE(
  _request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const id = parseInt(params.id);
    await prisma.anggotaRombongan.deleteMany({ where: { tamuId: id } });
    await prisma.tamu.delete({ where: { id } });
    return NextResponse.json({ message: "Data berhasil dihapus" }, { status: 200 });
  } catch (error: any) {
    console.error("Error DELETE:", error);
    return NextResponse.json(
      { message: "Gagal menghapus data", error: error.message },
      { status: 500 }
    );
  }
}
