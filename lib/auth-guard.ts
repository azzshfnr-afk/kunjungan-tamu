/**
 * Penjaga akses untuk route yang menyentuh data identitas.
 *
 * Sumber sesi ada tiga, diperiksa berurutan:
 *   1. Cookie `admin_token`  → peran ADMIN (login admin SSO).
 *   2. Cookie `sso_token`    → peran KARYAWAN (login karyawan SSO).
 *   3. Header token statis   → peran PETUGAS/ADMIN (jalur satpam/gate).
 *
 * JWT SSO di-decode tanpa verifikasi tanda tangan — token didapat lewat
 * endpoint login yang sudah menembak SSO, jadi cookie httpOnly cukup
 * sebagai sinyal sesi untuk aplikasi internal ini. Yang diperiksa:
 * kehadiran `user` di payload dan `exp` yang belum lewat.
 */

import { NextResponse } from "next/server";
import { departemenDariUsername, resolveAdminDb } from "@/lib/pemetaan-admin";

// SUPER_ADMIN = tier tertinggi (lintas departemen, kelola sistem). Diturunkan
// dari AdminDepartemen.role, bukan dari kanal login. SUPER_ADMIN otomatis
// memenuhi syarat endpoint yang mengizinkan "ADMIN" (lihat pastikanBerwenang).
export type Peran = "PETUGAS" | "KARYAWAN" | "ADMIN" | "SUPER_ADMIN";

export type Sesi = {
  nama: string;
  username: string | null;
  email: string | null;
  peran: Peran;
  departemen: string | null;
};

export class TidakBerwenangError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "TidakBerwenangError";
    this.status = status;
  }
}

function bacaKookie(request: Request, nama: string): string | null {
  const header = request.headers.get("cookie");
  if (!header) return null;
  for (const bagian of header.split(";")) {
    const idx = bagian.indexOf("=");
    if (idx < 0) continue;
    const k = bagian.slice(0, idx).trim();
    if (k === nama) return decodeURIComponent(bagian.slice(idx + 1).trim());
  }
  return null;
}

function decodeJwt(token: string): Record<string, any> | null {
  try {
    const bagian = token.split(".");
    if (bagian.length < 2) return null;
    const payload = JSON.parse(
      Buffer.from(bagian[1], "base64url").toString("utf8")
    );
    if (
      typeof payload?.exp === "number" &&
      payload.exp * 1000 < Date.now()
    ) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

function sesiDariToken(token: string, peran: Peran): Sesi | null {
  const payload = decodeJwt(token);
  if (!payload) return null;
  const user = payload.user ?? payload;
  if (!user) return null;
  const username: string | null = user.username ?? null;
  return {
    nama: user.name ?? (peran === "ADMIN" ? "admin" : "karyawan"),
    username,
    email: user.email ?? null,
    peran,
    departemen: departemenDariUsername(username),
  };
}

/**
 * Perkaya sesi admin/karyawan dari DB AdminDepartemen:
 *  - role SUPER_ADMIN → naikkan peran ke SUPER_ADMIN (departemen null = semua).
 *  - role ADMIN / tak terdaftar → pertahankan peran kanal, set departemen dari DB
 *    (fallback peta hardcoded sudah dilakukan di resolveAdminDb).
 */
async function perkayaPeran(sesi: Sesi): Promise<Sesi> {
  if (!sesi.username) return sesi;
  const r = await resolveAdminDb(sesi.username);
  if (r.roleDb === "SUPER_ADMIN") {
    return { ...sesi, peran: "SUPER_ADMIN", departemen: null };
  }
  return { ...sesi, departemen: r.departemen ?? sesi.departemen };
}

async function ambilSesi(request: Request): Promise<Sesi | null> {
  const tokenAdmin = bacaKookie(request, "admin_token");
  if (tokenAdmin) {
    const sesi = sesiDariToken(tokenAdmin, "ADMIN");
    if (sesi) return perkayaPeran(sesi);
  }

  // Cookie satpam → peran PETUGAS (satu-satunya jalur cookie untuk gate/verify).
  const tokenPetugasCookie = bacaKookie(request, "petugas_token");
  if (tokenPetugasCookie) {
    const sesi = sesiDariToken(tokenPetugasCookie, "PETUGAS");
    if (sesi) return sesi;
  }

  const tokenSso = bacaKookie(request, "sso_token");
  if (tokenSso) {
    const sesi = sesiDariToken(tokenSso, "KARYAWAN");
    if (sesi) return perkayaPeran(sesi);
  }

  // Fallback header statis untuk jalur petugas/satpam (gate verify, dll.).
  const tokenPetugas = process.env.PETUGAS_API_TOKEN;
  const tokenAdminEnv = process.env.ADMIN_API_TOKEN;
  const dikirim =
    request.headers.get("x-petugas-token") ??
    request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ??
    null;

  if (dikirim) {
    if (tokenAdminEnv && dikirim === tokenAdminEnv) {
      return {
        nama: request.headers.get("x-nama-petugas") ?? "admin",
        username: null,
        email: null,
        peran: "ADMIN",
        departemen: null,
      };
    }
    if (tokenPetugas && dikirim === tokenPetugas) {
      return {
        nama: request.headers.get("x-nama-petugas") ?? "petugas",
        username: null,
        email: null,
        peran: "PETUGAS",
        departemen: null,
      };
    }
  }

  return null;
}

export async function pastikanBerwenang(
  request: Request,
  peranDiizinkan: Peran[] = ["PETUGAS", "KARYAWAN", "ADMIN"]
): Promise<Sesi> {
  const sesi = await ambilSesi(request);
  if (!sesi) {
    throw new TidakBerwenangError(
      401,
      "Autentikasi diperlukan untuk mengakses data ini."
    );
  }
  // SUPER_ADMIN adalah superset ADMIN: endpoint yang mengizinkan "ADMIN"
  // otomatis mengizinkan super admin tanpa perlu menambah ke tiap daftar.
  const lolos =
    peranDiizinkan.includes(sesi.peran) ||
    (sesi.peran === "SUPER_ADMIN" && peranDiizinkan.includes("ADMIN"));
  if (!lolos) {
    throw new TidakBerwenangError(403, "Peran Anda tidak berhak mengakses data ini.");
  }
  return sesi;
}

export function responsError(e: unknown): NextResponse {
  if (e instanceof TidakBerwenangError) {
    return NextResponse.json({ ok: false, message: e.message }, { status: e.status });
  }
  console.error("[api] kesalahan tidak tertangani:", e);
  return NextResponse.json(
    { ok: false, message: "Terjadi kesalahan pada server." },
    { status: 500 }
  );
}

/**
 * Pembatas laju sederhana berbasis memori, untuk endpoint yang mahal
 * (scan KTP, chat asisten) agar satu klien tidak menghabiskan kapasitas
 * AI service.
 */
const jejakLaju = new Map<string, number[]>();

export function lewatiBatasLaju(
  kunci: string,
  maksPermintaan: number,
  jendelaMs: number
): boolean {
  const sekarang = Date.now();
  const sebelumnya = (jejakLaju.get(kunci) ?? []).filter((t) => sekarang - t < jendelaMs);

  if (sebelumnya.length >= maksPermintaan) {
    jejakLaju.set(kunci, sebelumnya);
    return false;
  }
  sebelumnya.push(sekarang);
  jejakLaju.set(kunci, sebelumnya);

  if (jejakLaju.size > 5000) {
    for (const [k, v] of jejakLaju) {
      if (v.every((t) => sekarang - t > jendelaMs)) jejakLaju.delete(k);
    }
  }
  return true;
}

export function ipPemanggil(request: Request): string {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    request.headers.get("x-real-ip") ??
    "tanpa-ip"
  );
}
