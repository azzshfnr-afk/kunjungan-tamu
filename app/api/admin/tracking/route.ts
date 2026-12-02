import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { pastikanBerwenang, responsError } from "@/lib/auth-guard";

export async function GET(req: Request) {
  try {
    await pastikanBerwenang(req, ["KARYAWAN", "ADMIN", "PETUGAS"]);

    const { searchParams } = new URL(req.url);
    const tamuId = searchParams.get("tamuId");
    const uidNfc = searchParams.get("uidNfc");

    if (tamuId) {
      const logs = await prisma.logTracking.findMany({
        where: { tamuId: Number(tamuId) },
        include: { kartuNfc: true },
        orderBy: { waktuTap: "desc" },
      });
      return NextResponse.json({ ok: true, data: logs });
    }
    if (uidNfc) {
      const kartu = await prisma.kartuNfc.findUnique({ where: { uidKartu: uidNfc } });
      if (!kartu) {
        return NextResponse.json({ ok: false, message: "Kartu tidak ditemukan" }, { status: 404 });
      }
      const logs = await prisma.logTracking.findMany({
        where: { kartuNfcId: kartu.id },
        include: { tamu: true },
        orderBy: { waktuTap: "desc" },
      });
      return NextResponse.json({ ok: true, data: logs });
    }
    return NextResponse.json({ ok: false, message: "Harap kirimkan tamuId atau uidNfc" }, { status: 400 });
  } catch (error) {
    return responsError(error);
  }
}
