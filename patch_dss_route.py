import sys
from pathlib import Path

p = Path(sys.argv[1] if len(sys.argv) > 1 else "dss_route.ts")
t = p.read_text(encoding="utf-8")

def ganti(lama, baru, label):
    n = t.count(lama)
    if n != 1:
        sys.exit(f"ABORT [{label}]: jangkar ditemukan {n}x (harus 1x)")
    return t.replace(lama, baru)

# A) konstanta area + host
a1 = '''/**
 * Tingkat kerawanan area tujuan (1 = administratif, 5 = area proses kritis).
 * Ganti dengan klasifikasi resmi K3 perusahaan.
 */
const RISIKO_GEDUNG: Record<string, number> = {
  "Gedung Administrasi": 1,
  "Gedung Riset": 2,
  "Gedung Logistik": 3,
  "Gedung K3": 2,
  "Gedung Pemeliharaan": 4,
  "Gedung Produksi": 5,
};
const RISIKO_DEFAULT = 3;'''
b1 = '''/**
 * Area — tingkat risiko lokasi yang dikunjungi (kriteria COST, skala 1–5).
 * Dipetakan dari departemen tujuan. Sejajarkan dengan klasifikasi K3 resmi
 * dan pemetaan_departemen_area di ai-service/config/model_topsis.json.
 * Kunci di sini mengikuti daftar departemen pada form registrasi.
 */
const PEMETAAN_AREA: Record<string, number> = {
  "Departemen Produksi": 5,
  "Departemen Pemeliharaan": 4,
  "Departemen Logistik": 3,
  "Departemen K3 & Lingkungan": 3,
  "Departemen Riset & Pengembangan": 2,
  "Departemen IT": 2,
  "Departemen SDM": 1,
  "Departemen Keuangan": 1,
  "Departemen Pemasaran": 1,
  "Departemen Hukum & Kepatuhan": 1,
};
const AREA_DEFAULT = 3; // departemen tak dikenal → risiko menengah (konservatif)

/**
 * Host — kedudukan pihak yang dikunjungi sebagai penjamin (benefit, 1–5).
 * Belum ada data level karyawan di skema, jadi sementara bernilai tetap.
 * Catat di Bab III sebagai nilai default; ganti bila data jabatan tersedia.
 */
const HOST_DEFAULT = 3;'''
t = ganti(a1, b1, "konstanta")

# B) tambah field departemen ke tipe parameter
a2 = '''    gedungTujuan: string | null;
    tanggalKunjungan: Date | null;'''
b2 = '''    gedungTujuan: string | null;
    departemen: string | null;
    tanggalKunjungan: Date | null;'''
t = ganti(a2, b2, "tipe-departemen")

# C) badan fungsi: dari kelengkapanData sampai akhir return
a3 = '''  const kelengkapanData =
    butirKelengkapan.filter(Boolean).length / butirKelengkapan.length;

  // ── Kualitas enrollment biometrik (benefit) ──
  // Wajah berkualitas rendah berarti gate lebih sering gagal dan lebih sering
  // jatuh ke manual override — relevan untuk keputusan meloloskan ke area berisiko.
  const kualitasWajah = t.identitasTamu?.wajah[0]?.kualitas ?? 0;

  // ── Riwayat kepatuhan (benefit) ──
  const kunjunganSelesai = riwayat?.selesai ?? 0;
  const riwayatTidakCheckout = riwayat?.tidakCheckout ?? 0;

  // ── Tingkat risiko area tujuan (cost) ──
  const risikoArea = RISIKO_GEDUNG[t.gedungTujuan ?? ""] ?? RISIKO_DEFAULT;

  // ── Durasi kunjungan dalam jam (cost) ──
  const durasiJam =
    t.waktuCheckIn && t.waktuCheckOut
      ? Math.max(
          0,
          (t.waktuCheckOut.getTime() - t.waktuCheckIn.getTime()) / 3_600_000
        )
      : 0;

  // ── Jumlah orang (cost) ──
  const jumlahOrang = 1 + t.anggotaRombongan.length;

  // ── Jarak hari antara pengajuan dan tanggal kunjungan (benefit) ──
  // Pengajuan mendadak menyulitkan koordinasi pengamanan; diajukan jauh hari
  // lebih baik. Dibatasi 14 hari agar pengajuan 3 bulan di muka tidak
  // mendominasi normalisasi.
  const jarakHari = t.tanggalKunjungan
    ? Math.min(
        14,
        Math.max(
          0,
          Math.floor((t.tanggalKunjungan.getTime() - Date.now()) / 86_400_000)
        )
      )
    : 0;

  return {
    kelengkapan_data: Number(kelengkapanData.toFixed(4)),
    kualitas_wajah: Number(Number(kualitasWajah).toFixed(4)),
    kunjungan_selesai: kunjunganSelesai,
    riwayat_tidak_checkout: riwayatTidakCheckout,
    risiko_area: risikoArea,
    durasi_jam: Number(durasiJam.toFixed(2)),
    jumlah_orang: jumlahOrang,
    jarak_hari_pengajuan: jarakHari,
  };'''
b3 = '''  const kelengkapan = butirKelengkapan.filter(Boolean).length; // 0–7

  // ── Area — risiko lokasi tujuan (cost, 1–5) ──
  const area = PEMETAAN_AREA[t.departemen ?? ""] ?? AREA_DEFAULT;

  // ── Rekam jejak — riwayat kepatuhan tamu (benefit, 1–5) ──
  // Mulai 3 (netral untuk tamu baru), naik tiap kunjungan selesai, turun tiap
  // riwayat tidak check-out, dibatasi 1–5.
  const selesai = riwayat?.selesai ?? 0;
  const tidakCheckout = riwayat?.tidakCheckout ?? 0;
  const rekamJejak = Math.max(1, Math.min(5, 3 + Math.min(2, selesai) - Math.min(2, tidakCheckout)));

  // ── Host — kedudukan penjamin (benefit, 1–5). Default; lihat catatan konstanta. ──
  return {
    area,
    kelengkapan,
    rekam_jejak: rekamJejak,
    host: HOST_DEFAULT,
  };'''
t = ganti(a3, b3, "badan-fungsi")

p.write_text(t, encoding="utf-8")
print("OK: turunkanKriteria disesuaikan ke 4 kriteria")
