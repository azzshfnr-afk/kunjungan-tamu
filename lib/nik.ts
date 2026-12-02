/**
 * Validasi NIK e-KTP (16 digit) — dipakai untuk menangkap salah baca OCR
 * tanpa menambah model apa pun.
 *
 * Struktur NIK: PP KK CC DD MM YY XXXX
 *   PP   provinsi
 *   KK   kabupaten/kota
 *   CC   kecamatan
 *   DD   tanggal lahir (ditambah 40 untuk perempuan)
 *   MM   bulan lahir
 *   YY   dua digit tahun lahir
 *   XXXX nomor urut (tidak boleh 0000)
 *
 * Nilai praktisnya: PaddleOCR cenderung tertukar antara 8/B, 0/O, 1/7.
 * Kesalahan semacam itu sering membuat bagian tanggal jadi mustahil
 * (bulan 17, tanggal 92), sehingga terdeteksi di sini.
 */

/** Kode provinsi yang dipakai Kemendagri (11–96, dengan beberapa lompatan). */
const KODE_PROVINSI = new Set([
  11, 12, 13, 14, 15, 16, 17, 18, 19, 21, // Sumatera + Kepri
  31, 32, 33, 34, 35, 36, // Jawa
  51, 52, 53, // Bali & Nusa Tenggara
  61, 62, 63, 64, 65, // Kalimantan
  71, 72, 73, 74, 75, 76, // Sulawesi
  81, 82, // Maluku
  91, 92, 93, 94, 95, 96, // Papua (termasuk provinsi pemekaran)
]);

export type JenisKelamin = "LAKI_LAKI" | "PEREMPUAN";

export type HasilValidasiNik = {
  valid: boolean;
  /** Daftar alasan kalau tidak valid. Kosong kalau valid. */
  masalah: string[];
  kodeProvinsi?: number;
  jenisKelamin?: JenisKelamin;
  /** Format YYYY-MM-DD. Abad ditebak, jadi anggap sebagai perkiraan. */
  tanggalLahir?: string;
  /** true kalau abad kelahiran ditebak dari dua digit tahun. */
  tahunPerkiraan?: boolean;
};

/** Buang semua karakter non-digit — OCR sering menyisipkan spasi atau titik. */
export function bersihkanNik(mentah: string | null | undefined): string {
  return (mentah ?? "").replace(/\D/g, "");
}

export function validasiNik(mentah: string | null | undefined): HasilValidasiNik {
  const nik = bersihkanNik(mentah);
  const masalah: string[] = [];

  if (nik.length === 0) {
    return { valid: false, masalah: ["NIK kosong"] };
  }
  if (nik.length !== 16) {
    return { valid: false, masalah: [`NIK harus 16 digit, terbaca ${nik.length} digit`] };
  }

  const kodeProvinsi = Number(nik.slice(0, 2));
  const ddMentah = Number(nik.slice(6, 8));
  const bulan = Number(nik.slice(8, 10));
  const yy = Number(nik.slice(10, 12));
  const urut = Number(nik.slice(12, 16));

  if (!KODE_PROVINSI.has(kodeProvinsi)) {
    masalah.push(`Kode provinsi "${nik.slice(0, 2)}" tidak dikenal`);
  }

  const jenisKelamin: JenisKelamin = ddMentah > 40 ? "PEREMPUAN" : "LAKI_LAKI";
  const tanggal = ddMentah > 40 ? ddMentah - 40 : ddMentah;

  if (tanggal < 1 || tanggal > 31) {
    masalah.push(`Tanggal lahir "${nik.slice(6, 8)}" tidak mungkin`);
  }
  if (bulan < 1 || bulan > 12) {
    masalah.push(`Bulan lahir "${nik.slice(8, 10)}" tidak mungkin`);
  }
  if (urut === 0) {
    masalah.push("Nomor urut tidak boleh 0000");
  }

  // Tebak abad: NIK tidak menyimpan abad, jadi diasumsikan usia < 100 tahun.
  const duaDigitTahunIni = new Date().getFullYear() % 100;
  const tahun = yy > duaDigitTahunIni ? 1900 + yy : 2000 + yy;

  let tanggalLahir: string | undefined;
  if (tanggal >= 1 && tanggal <= 31 && bulan >= 1 && bulan <= 12) {
    const d = new Date(Date.UTC(tahun, bulan - 1, tanggal));
    // Tolak tanggal yang "menggulung" (31 Februari jadi 3 Maret).
    if (d.getUTCMonth() === bulan - 1 && d.getUTCDate() === tanggal) {
      tanggalLahir = d.toISOString().slice(0, 10);
    } else {
      masalah.push(`Tanggal ${tanggal}-${bulan}-${tahun} tidak ada di kalender`);
    }
  }

  return {
    valid: masalah.length === 0,
    masalah,
    kodeProvinsi,
    jenisKelamin,
    tanggalLahir,
    tahunPerkiraan: true,
  };
}

/**
 * Hash NIK untuk indeks pencarian & dedup identitas.
 *
 * NIK_PEPPER wajib diisi dan JANGAN pernah diganti setelah ada data —
 * mengganti pepper membuat semua nikHash lama tidak bisa dicocokkan lagi,
 * sehingga tamu lama terdaftar ulang dan enrollment wajahnya terputus.
 */
export function hashNik(nik: string): string {
  // require lokal supaya modul ini tetap bisa diimpor dari komponen client
  // (bagian validasinya) tanpa menarik modul node:crypto ke bundle browser.
  const { createHash } = require("node:crypto") as typeof import("node:crypto");
  const pepper = process.env.NIK_PEPPER;
  if (!pepper) {
    throw new Error(
      "NIK_PEPPER belum diset di environment. Isi dengan string acak panjang dan jangan diubah setelah ada data."
    );
  }
  return createHash("sha256").update(`${bersihkanNik(nik)}:${pepper}`).digest("hex");
}

/** Samarkan NIK untuk log dan pesan error: 3215********1234 */
export function samarkanNik(nik: string): string {
  const b = bersihkanNik(nik);
  if (b.length !== 16) return "*".repeat(b.length);
  return `${b.slice(0, 4)}${"*".repeat(8)}${b.slice(12)}`;
}
