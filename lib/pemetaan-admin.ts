/**
 * Peta username SSO → departemen admin.
 *
 * Alasan dibuat sebagai konfigurasi lokal, bukan kolom di database:
 * payload SSO Pupuk Kujang memulangkan `username`, `name`, `email`,
 * `organization`, tetapi isi `organization` belum terjamin sama persis
 * dengan nama departemen yang dipakai pada form registrasi tamu. Agar
 * filter dashboard tidak nol-match, departemen admin diturunkan dari peta
 * di bawah ini.
 *
 * Nilai departemen di sini WAJIB sama persis dengan opsi di form
 * registrasi tamu dan dengan `GEDUNG_PER_DEPARTEMEN` di
 * app/api/tamu/route.ts. Tambahkan baris saat admin baru dibuat.
 */

export const DEPARTEMEN_PER_USERNAME: Record<string, string> = {
  "admin.produksi": "Departemen Produksi",
  "admin.pemeliharaan": "Departemen Pemeliharaan",
  "admin.k3": "Departemen K3 & Lingkungan",
  "admin.sdm": "Departemen SDM",
  "admin.keuangan": "Departemen Keuangan",
  "admin.pemasaran": "Departemen Pemasaran",
  "admin.logistik": "Departemen Logistik",
  "admin.it": "Departemen IT",
  "admin.hukum": "Departemen Hukum & Kepatuhan",
  "admin.rnd": "Departemen Riset & Pengembangan",
};

export function departemenDariUsername(
  username: string | null | undefined
): string | null {
  if (!username) return null;
  return DEPARTEMEN_PER_USERNAME[username.toLowerCase()] ?? null;
}

// ── Resolusi dari DB (Fase 3+): tabel AdminDepartemen jadi sumber OTORITATIF
// untuk role (ADMIN/SUPER_ADMIN) dan departemen admin, dengan FALLBACK ke peta
// hardcoded di atas bila username tak ada di DB atau DB error. ──

import { prisma } from "@/lib/prisma";

export type ResolusiAdmin = {
  /** Role dari DB: "SUPER_ADMIN", "ADMIN", atau null bila tak terdaftar di DB. */
  roleDb: "ADMIN" | "SUPER_ADMIN" | null;
  /** Departemen efektif (null untuk super admin / tak terpetakan). */
  departemen: string | null;
};

export async function resolveAdminDb(
  username: string | null | undefined
): Promise<ResolusiAdmin> {
  const u = (username ?? "").trim().toLowerCase();
  if (!u) return { roleDb: null, departemen: null };
  try {
    const row = await prisma.adminDepartemen.findUnique({
      where: { username: u },
      select: { role: true, aktif: true, departemen: { select: { nama: true } } },
    });
    if (row && row.aktif) {
      const roleDb = row.role === "SUPER_ADMIN" ? "SUPER_ADMIN" : "ADMIN";
      return {
        roleDb,
        departemen: roleDb === "SUPER_ADMIN" ? null : (row.departemen?.nama ?? departemenDariUsername(u)),
      };
    }
  } catch (e) {
    console.warn("[pemetaan-admin] gagal baca AdminDepartemen, fallback hardcoded:", e);
  }
  // Tak ada di DB (atau error) → fallback peta hardcoded.
  return { roleDb: null, departemen: departemenDariUsername(u) };
}

/** Departemen admin dari DB (fallback hardcoded) — untuk server component. */
export async function departemenDariUsernameDb(
  username: string | null | undefined
): Promise<string | null> {
  return (await resolveAdminDb(username)).departemen;
}
