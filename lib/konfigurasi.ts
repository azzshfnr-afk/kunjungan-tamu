/**
 * Pembacaan Konfigurasi kebijakan dari DB (tabel Konfigurasi), dengan cache
 * singkat + FALLBACK ke nilai default. Semua konsumen kebijakan membaca lewat
 * sini sehingga nilai bisa diatur super admin di /admin/pengaturan tanpa ubah
 * kode. Bila DB kosong/error, perilaku default (konstanta lama) dipertahankan.
 */
import { prisma } from "@/lib/prisma";

type Entry = { nilai: string; exp: number };
const cache = new Map<string, Entry>();
const TTL_MS = 30_000;

/** Kunci konfigurasi yang dikenal + nilai default (juga di-seed ke DB). */
export const KONFIG_DEFAULT: Record<string, string> = {
  satpam_retensi_hari: "0",          // hari tenggang tampil setelah hari check-out
  jam_operasional_mulai: "",         // "HH:mm" kosong = tanpa batas
  jam_operasional_selesai: "",       // "HH:mm" kosong = tanpa batas
  masa_berlaku_tiket_jam: "24",      // referensi KB D2 (informasional)
  dss_ambang_disarankan: "0.60",     // referensi ambang DSS (enforcement di ai-service)
  dss_ambang_pertimbangkan: "0.40",
};

/**
 * Buang entri cache agar pembacaan berikutnya mengambil nilai terbaru dari DB.
 * Dipanggil saat super admin menyimpan konfigurasi supaya perubahan (mis.
 * ambang DSS) berlaku SEKETIKA tanpa menunggu TTL cache habis.
 */
export function hapusCacheKonfig(kunci?: string): void {
  if (kunci) cache.delete(kunci);
  else cache.clear();
}

export async function bacaKonfig(kunci: string, fallback = ""): Promise<string> {
  const now = Date.now();
  const c = cache.get(kunci);
  if (c && c.exp > now) return c.nilai;
  try {
    const row = await prisma.konfigurasi.findUnique({ where: { kunci }, select: { nilai: true } });
    const nilai = row?.nilai ?? KONFIG_DEFAULT[kunci] ?? fallback;
    cache.set(kunci, { nilai, exp: now + TTL_MS });
    return nilai;
  } catch {
    return c?.nilai ?? KONFIG_DEFAULT[kunci] ?? fallback;
  }
}

export async function bacaKonfigAngka(kunci: string, fallback: number): Promise<number> {
  const s = await bacaKonfig(kunci, String(fallback));
  const n = Number(s);
  return Number.isFinite(n) ? n : fallback;
}

/** "HH:mm" → menit sejak 00:00, atau null bila kosong/invalid. */
export function menitDariJam(hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec((hhmm ?? "").trim());
  if (!m) return null;
  const jam = Number(m[1]), menit = Number(m[2]);
  if (jam > 23 || menit > 59) return null;
  return jam * 60 + menit;
}
