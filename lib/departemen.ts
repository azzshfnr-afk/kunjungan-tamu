/**
 * Akses data Departemen — DB sebagai sumber OTORITATIF, dengan FALLBACK ke
 * daftar hardcoded bila tabel kosong atau DB error. Dengan begitu penambahan
 * manajemen departemen (Fase 3) bersifat aditif: alur lama tetap jalan meski
 * seed belum ada.
 */

import { prisma } from "@/lib/prisma";

export type DepartemenRingkas = { nama: string; gedung: string };

/** Fallback bila DB kosong/error — cermin daftar hardcoded lama. */
export const DEPARTEMEN_FALLBACK: DepartemenRingkas[] = [
  { nama: "Departemen Produksi", gedung: "Gedung Produksi" },
  { nama: "Departemen Pemeliharaan", gedung: "Gedung Pemeliharaan" },
  { nama: "Departemen K3 & Lingkungan", gedung: "Gedung K3" },
  { nama: "Departemen SDM", gedung: "Gedung Administrasi" },
  { nama: "Departemen Keuangan", gedung: "Gedung Administrasi" },
  { nama: "Departemen Pemasaran", gedung: "Gedung Administrasi" },
  { nama: "Departemen Logistik", gedung: "Gedung Logistik" },
  { nama: "Departemen IT", gedung: "Gedung Administrasi" },
  { nama: "Departemen Hukum & Kepatuhan", gedung: "Gedung Administrasi" },
  { nama: "Departemen Riset & Pengembangan", gedung: "Gedung Riset" },
];

const GEDUNG_DEFAULT = "Gedung Administrasi";

/** Daftar departemen AKTIF untuk ditampilkan di form registrasi. */
export async function ambilDepartemenAktif(): Promise<DepartemenRingkas[]> {
  try {
    const rows = await prisma.departemen.findMany({
      where: { aktif: true },
      orderBy: { nama: "asc" },
      select: { nama: true, gedung: true },
    });
    if (rows.length > 0) return rows;
  } catch (e) {
    console.warn("[departemen] gagal baca DB, pakai fallback:", e);
  }
  return DEPARTEMEN_FALLBACK;
}

/** Gedung untuk sebuah nama departemen (DB dulu, lalu fallback). */
export async function gedungUntukDepartemen(nama: string | null | undefined): Promise<string> {
  const n = (nama ?? "").trim();
  if (!n) return GEDUNG_DEFAULT;
  try {
    const row = await prisma.departemen.findUnique({ where: { nama: n }, select: { gedung: true } });
    if (row?.gedung) return row.gedung;
  } catch (e) {
    console.warn("[departemen] gagal lookup gedung, pakai fallback:", e);
  }
  return DEPARTEMEN_FALLBACK.find((d) => d.nama === n)?.gedung ?? GEDUNG_DEFAULT;
}
