/**
 * Token tiket kunjungan dan pembuatan QR Code.
 *
 * Masalah yang diperbaiki: QR yang lama berisi "PKC-0001" — berurutan, pendek,
 * dan bisa diketik orang lain. Siapa pun bisa menebak ID kunjungan orang lain
 * dan memunculkan data reservasinya di layar petugas. Verifikasi wajah memang
 * masih menahan orang asing lewat gate, tapi ID yang bisa ditebak membuat
 * jalur manual override jadi titik lemah, dan membuka kebocoran data reservasi.
 *
 * Penggantinya: token acak 32 byte (256 bit) berbasis CSPRNG, tersimpan di
 * kolom unik `Tamu.tiketToken`. Itulah isi QR. Kode "PKC-0001" tetap ada
 * sebagai label yang dibaca manusia, tapi bukan kunci akses.
 *
 * Dipilih token opaque, bukan JWT/HMAC, dengan tiga alasan: bisa dicabut
 * seketika (hapus kolomnya), tidak membawa data apa pun kalau QR-nya
 * difoto orang, dan tidak ada secret yang perlu dirotasi.
 *
 * Dependensi: npm i qrcode && npm i -D @types/qrcode
 */

import { randomBytes, timingSafeEqual } from "node:crypto";
import QRCode from "qrcode";

/** Prefiks supaya token mudah dikenali di log dan saat debugging. */
const PREFIKS = "PKCT";

/**
 * Token tiket: PKCT + 43 karakter base64url ≈ 256 bit entropi.
 * Dengan ruang sebesar ini, menebak satu token yang sah tidak mungkin
 * dilakukan dengan percobaan berulang.
 */
export function buatTiketToken(): string {
  return `${PREFIKS}${randomBytes(32).toString("base64url")}`;
}

/** Bentuk kode yang dibaca manusia: PKC-0001. Hanya label, bukan kunci. */
export function buatKodeKunjungan(idTamu: number): string {
  return `PKC-${String(idTamu).padStart(4, "0")}`;
}

/** Saring input sebelum query database — tolak yang jelas bukan token. */
export function bentukTokenValid(token: unknown): token is string {
  return (
    typeof token === "string" &&
    token.startsWith(PREFIKS) &&
    token.length >= PREFIKS.length + 40 &&
    token.length <= 80 &&
    /^[A-Za-z0-9_-]+$/.test(token.slice(PREFIKS.length))
  );
}

/**
 * Perbandingan tahan timing attack. Untuk pencarian token di database
 * tidak dipakai (query-nya memang by index), tapi berguna saat membandingkan
 * token yang sudah diambil, mis. pada konfirmasi dua langkah.
 */
export function tokenSama(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

/**
 * QR sebagai PNG buffer, untuk dilampirkan ke email.
 *
 * Dibuat lokal, bukan lewat api.qrserver.com seperti route lama. Dua alasan:
 * ID kunjungan tidak lagi dikirim ke layanan pihak ketiga, dan tiket tidak
 * rusak ketika layanan itu sedang mati.
 *
 * errorCorrectionLevel "H" (toleransi ~30%) menyamai setelan QRCodeSVG di
 * frontend, supaya QR di email dan di layar sukses sama-sama masih terbaca
 * saat tercetak kurang tajam atau layar ponsel tamu tergores.
 */
export async function buatQrPng(isi: string): Promise<Buffer> {
  return QRCode.toBuffer(isi, {
    type: "png",
    errorCorrectionLevel: "H",
    margin: 2,
    width: 360,
    color: { dark: "#166534", light: "#FFFFFF" },
  });
}
