/**
 * Penyimpanan berkas identitas DI LUAR folder /public.
 *
 * Masalah yang diperbaiki: route registrasi yang lama menulis foto e-KTP ke
 * `public/uploads/`, sehingga setiap foto KTP bisa diunduh siapa pun yang
 * punya URL-nya, tanpa login. Di sini berkas disimpan di STORAGE_DIR dan
 * hanya bisa dibaca lewat /api/berkas/... yang memeriksa sesi petugas.
 */

import { mkdir, writeFile, readFile, stat } from "node:fs/promises";
import { join, normalize, sep, extname } from "node:path";
import { randomUUID } from "node:crypto";

/** Default ./storage di root proyek — pastikan masuk .gitignore. */
const AKAR = process.env.STORAGE_DIR
  ? normalize(process.env.STORAGE_DIR)
  : join(process.cwd(), "storage");

export type KategoriBerkas = "ktp-asli" | "ktp-crop" | "wajah" | "gate" | "surat-tugas";

const EKSTENSI_DIIZINKAN = new Set([".jpg", ".jpeg", ".png", ".webp"]);
const MIME_DIIZINKAN = new Set(["image/jpeg", "image/png", "image/webp"]);

/** Batas ukuran unggahan gambar. Foto KTP 5 MB sudah sangat longgar. */
export const BATAS_UKURAN_BYTE = 5 * 1024 * 1024;

// ── Dokumen pendukung (Surat Tugas): hanya PDF & Word, batas 10 MB. ──
export const MAKS_SURAT_TUGAS = 10 * 1024 * 1024;
const MIME_DOKUMEN = new Set([
  "application/pdf",
  "application/msword", // .doc
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document", // .docx
]);
const EKSTENSI_DOKUMEN = new Set([".pdf", ".doc", ".docx"]);

export function tipeMimeDiizinkan(tipe: string): boolean {
  return MIME_DIIZINKAN.has(tipe);
}

export function tipeDokumenDiizinkan(tipe: string): boolean {
  return MIME_DOKUMEN.has(tipe);
}

function ekstensiDari(namaBerkas: string, tipeMime: string): string {
  const dariNama = extname(namaBerkas).toLowerCase();
  if (EKSTENSI_DIIZINKAN.has(dariNama) || EKSTENSI_DOKUMEN.has(dariNama)) return dariNama;
  if (tipeMime === "image/png") return ".png";
  if (tipeMime === "image/webp") return ".webp";
  if (tipeMime === "application/pdf") return ".pdf";
  if (tipeMime === "application/msword") return ".doc";
  if (tipeMime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") return ".docx";
  return ".jpg";
}

/**
 * Simpan berkas dan kembalikan path RELATIF (itulah yang masuk database).
 * Berkas dipisah per bulan agar satu direktori tidak menampung puluhan ribu
 * entri — ini membuat backup dan penghapusan per periode retensi jauh lebih
 * mudah.
 */
export async function simpanBerkas(
  kategori: KategoriBerkas,
  buffer: Buffer,
  namaBerkasAsli: string,
  tipeMime: string
): Promise<string> {
  const sekarang = new Date();
  const periode = `${sekarang.getUTCFullYear()}-${String(sekarang.getUTCMonth() + 1).padStart(2, "0")}`;
  const ext = ekstensiDari(namaBerkasAsli, tipeMime);
  const nama = `${randomUUID()}${ext}`;

  const direktoriRelatif = join(kategori, periode);
  const direktoriAbsolut = join(AKAR, direktoriRelatif);
  await mkdir(direktoriAbsolut, { recursive: true });
  await writeFile(join(direktoriAbsolut, nama), buffer);

  // Selalu pakai "/" di database agar path tidak bergantung OS.
  return `${direktoriRelatif.split(sep).join("/")}/${nama}`;
}

/** Simpan hasil crop yang datang dari AI service sebagai base64. */
export async function simpanBase64(
  kategori: KategoriBerkas,
  b64: string,
  ext = ".jpg"
): Promise<string> {
  return simpanBerkas(kategori, Buffer.from(b64, "base64"), `crop${ext}`, "image/jpeg");
}

/**
 * Selesaikan path relatif menjadi absolut, dan tolak path traversal.
 * Tanpa pemeriksaan ini, "../../.env" pada URL bisa membaca berkas apa pun.
 */
export function pathAman(pathRelatif: string): string {
  const dinormalkan = normalize(pathRelatif).replace(/^(\.\.(\/|\\|$))+/, "");
  const absolut = join(AKAR, dinormalkan);
  if (!absolut.startsWith(AKAR + sep) && absolut !== AKAR) {
    throw new Error("Path berkas di luar direktori penyimpanan");
  }
  return absolut;
}

export async function bacaBerkas(pathRelatif: string): Promise<Buffer> {
  return readFile(pathAman(pathRelatif));
}

export async function berkasAda(pathRelatif: string): Promise<boolean> {
  try {
    const s = await stat(pathAman(pathRelatif));
    return s.isFile();
  } catch {
    return false;
  }
}

export function tipeMimeDariPath(pathRelatif: string): string {
  const ext = extname(pathRelatif).toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".webp") return "image/webp";
  if (ext === ".pdf") return "application/pdf";
  if (ext === ".doc") return "application/msword";
  if (ext === ".docx") return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  return "image/jpeg";
}

/**
 * Ambil satu dokumen (PDF/Word) dari FormData, memvalidasi tipe & ukuran di
 * SERVER (jangan percaya klien). Mengembalikan null bila field tidak ada.
 */
export async function ambilDokumenDariForm(
  formData: FormData,
  namaField: string
): Promise<{ buffer: Buffer; tipeMime: string; namaBerkas: string } | null> {
  const nilai = formData.get(namaField);
  if (!nilai || typeof nilai === "string") return null;

  const berkas = nilai as File;
  if (!berkas.size) return null;

  if (berkas.size > MAKS_SURAT_TUGAS) {
    throw new Error(
      `Ukuran ${namaField} ${(berkas.size / 1024 / 1024).toFixed(1)} MB melebihi batas ${MAKS_SURAT_TUGAS / 1024 / 1024} MB`
    );
  }
  if (!tipeDokumenDiizinkan(berkas.type)) {
    throw new Error(`Tipe berkas ${namaField} harus PDF atau Word (.pdf/.doc/.docx) (terbaca "${berkas.type}")`);
  }

  return {
    buffer: Buffer.from(await berkas.arrayBuffer()),
    tipeMime: berkas.type,
    namaBerkas: berkas.name || `${namaField}.pdf`,
  };
}

/**
 * Ambil satu berkas gambar dari FormData sambil memvalidasi tipe & ukuran.
 * Mengembalikan null kalau field-nya tidak ada.
 */
export async function ambilGambarDariForm(
  formData: FormData,
  namaField: string
): Promise<{ buffer: Buffer; tipeMime: string; namaBerkas: string } | null> {
  const nilai = formData.get(namaField);
  if (!nilai || typeof nilai === "string") return null;

  const berkas = nilai as File;
  if (!berkas.size) return null;

  if (berkas.size > BATAS_UKURAN_BYTE) {
    throw new Error(
      `Ukuran ${namaField} ${(berkas.size / 1024 / 1024).toFixed(1)} MB melebihi batas ${BATAS_UKURAN_BYTE / 1024 / 1024} MB`
    );
  }
  if (!tipeMimeDiizinkan(berkas.type)) {
    throw new Error(`Tipe berkas ${namaField} harus JPG, PNG, atau WEBP (terbaca "${berkas.type}")`);
  }

  return {
    buffer: Buffer.from(await berkas.arrayBuffer()),
    tipeMime: berkas.type,
    namaBerkas: berkas.name || `${namaField}.jpg`,
  };
}
