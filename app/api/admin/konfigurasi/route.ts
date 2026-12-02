/** Konfigurasi sistem key-value (super admin). GET: semua. PUT: upsert satu kunci. */
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { pastikanBerwenang, responsError } from "@/lib/auth-guard";
import { hapusCacheKonfig } from "@/lib/konfigurasi";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await pastikanBerwenang(request, ["SUPER_ADMIN"]);
    const data = await prisma.konfigurasi.findMany({ orderBy: { kunci: "asc" } });
    return NextResponse.json({ ok: true, data });
  } catch (e) {
    return responsError(e);
  }
}

export async function PUT(request: Request) {
  try {
    await pastikanBerwenang(request, ["SUPER_ADMIN"]);
    const body = await request.json().catch(() => ({}));
    const kunci = String((body as { kunci?: unknown }).kunci ?? "").trim();
    const nilai = String((body as { nilai?: unknown }).nilai ?? "");
    if (!kunci) {
      return NextResponse.json({ ok: false, message: "Kunci wajib diisi." }, { status: 400 });
    }
    const hasil = await prisma.konfigurasi.upsert({
      where: { kunci },
      update: { nilai },
      create: { kunci, nilai },
    });
    // Buang cache agar nilai baru (mis. ambang DSS) berlaku seketika.
    hapusCacheKonfig(kunci);
    return NextResponse.json({ ok: true, data: hasil });
  } catch (e) {
    return responsError(e);
  }
}
