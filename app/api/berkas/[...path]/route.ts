/**
 * GET /api/berkas/<kategori>/<periode>/<nama> — penyaji berkas identitas.
 *
 * Inilah pengganti `public/uploads`. Di route lama, foto e-KTP ditulis ke
 * dalam folder public, sehingga setiap foto bisa diunduh siapa pun yang punya
 * URL-nya — tanpa login, tanpa jejak. Di sini berkas berada di luar web root
 * dan setiap permintaan harus melewati pemeriksaan sesi.
 *
 * Catatan untuk dokumen privasi skripsi: akses foto identitas kini
 * terautentikasi, dan setiap pembacaan bisa dicatat bila diperlukan.
 */

import { NextResponse } from "next/server";
import { bacaBerkas, berkasAda, tipeMimeDariPath } from "@/lib/storage";
import { pastikanBerwenang, responsError } from "@/lib/auth-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Hanya kategori ini yang boleh disajikan lewat HTTP. */
const KATEGORI_BOLEH = new Set(["ktp-asli", "ktp-crop", "wajah", "gate", "surat-tugas"]);

export async function GET(
  request: Request,
  { params }: { params: Promise<{ path: string[] }> }
) {
  try {
    // Foto KTP dan wajah adalah data pribadi — hanya petugas, karyawan
    // berwenang, dan admin yang boleh membukanya.
    await pastikanBerwenang(request, ["PETUGAS", "KARYAWAN", "ADMIN"]);

    const { path: bagian } = await params;

    if (!Array.isArray(bagian) || bagian.length < 2) {
      return NextResponse.json({ ok: false, message: "Path berkas tidak lengkap." }, { status: 400 });
    }
    if (!KATEGORI_BOLEH.has(bagian[0])) {
      return NextResponse.json({ ok: false, message: "Kategori berkas tidak dikenal." }, { status: 400 });
    }
    // Tolak path traversal sedini mungkin; lib/storage juga memeriksanya lagi.
    if (bagian.some((s) => s === ".." || s.includes("/") || s.includes("\\"))) {
      return NextResponse.json({ ok: false, message: "Path berkas tidak valid." }, { status: 400 });
    }

    const pathRelatif = bagian.join("/");

    if (!(await berkasAda(pathRelatif))) {
      return NextResponse.json({ ok: false, message: "Berkas tidak ditemukan." }, { status: 404 });
    }

    const isi = await bacaBerkas(pathRelatif);

    return new NextResponse(new Uint8Array(isi), {
      status: 200,
      headers: {
        "Content-Type": tipeMimeDariPath(pathRelatif),
        "Content-Length": String(isi.byteLength),
        // Jangan pernah di-cache oleh proxy bersama atau CDN.
        "Cache-Control": "private, no-store, max-age=0",
        "Content-Disposition": "inline",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    return responsError(e);
  }
}
