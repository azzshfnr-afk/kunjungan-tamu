/**
 * GET /api/departemen — daftar departemen AKTIF untuk form registrasi (publik).
 * Sumber DB (manajemen departemen), fallback ke daftar hardcoded.
 */
import { NextResponse } from "next/server";
import { ambilDepartemenAktif } from "@/lib/departemen";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const data = await ambilDepartemenAktif();
  return NextResponse.json({ ok: true, data });
}
