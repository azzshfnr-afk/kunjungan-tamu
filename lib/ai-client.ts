/**
 * Satu-satunya pintu dari Next.js ke AI service (FastAPI).
 *
 * Prinsip yang dipegang file ini:
 *   1. Next.js tidak pernah memuat model. Semua inferensi lewat HTTP.
 *   2. AI service tidak pernah menyentuh database. Embedding dikirim
 *      bolak-balik sebagai base64, sehingga service bisa stateless dan
 *      di-restart kapan saja.
 *   3. Setiap panggilan punya timeout. Error bertipe, supaya route bisa
 *      membedakan "model menolak" (keputusan sah) dari "service mati"
 *      (harus jatuh ke verifikasi manual petugas).
 */

const BASE_URL = process.env.AI_SERVICE_URL ?? "http://127.0.0.1:8001";
const API_KEY = process.env.AI_SERVICE_API_KEY ?? "";

export type KodeErrorAi = "TIMEOUT" | "HTTP" | "JARINGAN" | "RESPONS_RUSAK";

export class AiServiceError extends Error {
  readonly kode: KodeErrorAi;
  readonly status?: number;

  constructor(kode: KodeErrorAi, message: string, status?: number) {
    super(message);
    this.name = "AiServiceError";
    this.kode = kode;
    this.status = status;
  }

  /** true kalau masalahnya di infrastruktur, bukan keputusan model. */
  get perluFallbackManual(): boolean {
    return this.kode === "TIMEOUT" || this.kode === "JARINGAN" || this.status === 503;
  }
}

export type Berkas = {
  buffer: Buffer;
  tipeMime: string;
  namaBerkas: string;
};

type OpsiPanggil = {
  /** Default 8000 ms. Untuk gate pakai 3000 ms agar petugas tidak menunggu. */
  timeoutMs?: number;
};

async function panggil<T>(
  path: string,
  isi: FormData | Record<string, unknown>,
  opsi: OpsiPanggil = {}
): Promise<T> {
  const { timeoutMs = 8000 } = opsi;
  const pembatal = new AbortController();
  const pewaktu = setTimeout(() => pembatal.abort(), timeoutMs);

  const headers: Record<string, string> = {};
  if (API_KEY) headers["X-API-Key"] = API_KEY;

  let body: BodyInit;
  if (isi instanceof FormData) {
    // Jangan set Content-Type manual — boundary multipart diisi runtime.
    body = isi;
  } else {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(isi);
  }

  try {
    const res = await fetch(`${BASE_URL}${path}`, {
      method: "POST",
      headers,
      body,
      signal: pembatal.signal,
      cache: "no-store",
    });

    if (!res.ok) {
      const teks = await res.text().catch(() => "");
      throw new AiServiceError(
        "HTTP",
        `AI service menolak ${path} dengan status ${res.status}: ${teks.slice(0, 300)}`,
        res.status
      );
    }

    try {
      return (await res.json()) as T;
    } catch {
      throw new AiServiceError("RESPONS_RUSAK", `Respons ${path} bukan JSON yang sah`);
    }
  } catch (e) {
    if (e instanceof AiServiceError) throw e;
    if ((e as Error)?.name === "AbortError") {
      throw new AiServiceError("TIMEOUT", `AI service tidak merespons ${path} dalam ${timeoutMs} ms`);
    }
    throw new AiServiceError("JARINGAN", `Gagal menghubungi AI service: ${(e as Error).message}`);
  } finally {
    clearTimeout(pewaktu);
  }
}

function formDenganBerkas(nama: string, berkas: Berkas): FormData {
  const fd = new FormData();
  fd.append(nama, new Blob([new Uint8Array(berkas.buffer)], { type: berkas.tipeMime }), berkas.namaBerkas);
  return fd;
}

// ─────────────────────────── MODUL 1 + 2: KTP & OCR ──────────────────────────

export type HasilScanKtp = {
  ok: boolean;
  /** Alasan kalau ok=false, mis. "KTP tidak terdeteksi pada gambar". */
  alasan?: string;
  nama: string | null;
  nik: string | null;
  confNama: number | null;
  confNik: number | null;
  skorDeteksi: number | null;
  /** Crop e-KTP hasil YOLO, base64 tanpa prefiks data URI. */
  cropB64: string | null;
  modelDeteksi: string;
  modelOcr: string;
  latencyMs: number;
};

/**
 * YOLOv10n mendeteksi dan meng-crop e-KTP, PaddleOCR membaca Nama & NIK.
 * Digabung jadi satu panggilan karena frontend hanya butuh hasil akhirnya.
 */
export function scanKtp(berkas: Berkas, opsi?: OpsiPanggil) {
  return panggil<HasilScanKtp>("/v1/ktp/scan", formDenganBerkas("image", berkas), {
    timeoutMs: 15000,
    ...opsi,
  });
}

// ──────────────────────── MODUL 3: WAJAH (InsightFace) ───────────────────────

export type HasilEmbedWajah = {
  ok: boolean;
  alasan?: string;
  /** 512 float32 little-endian, sudah L2-normalized, dikirim sebagai base64. */
  embeddingB64: string | null;
  dimensi: number;
  kualitas: number | null;
  modelVersi: string;
  latencyMs: number;
};

/**
 * Face enrollment: hasilkan template biometrik dari satu foto.
 * Quality gate (ukuran wajah, ketajaman, jumlah wajah) dijalankan di service.
 */
export function embedWajah(berkas: Berkas, opsi?: OpsiPanggil) {
  return panggil<HasilEmbedWajah>("/v1/face/embed", formDenganBerkas("image", berkas), {
    timeoutMs: 15000,
    ...opsi,
  });
}

export type HasilVerifikasiWajah = {
  ok: boolean;
  alasan?: string;
  skor: number | null;
  ambang: number;
  cocok: boolean;
  modelVersi: string;
  latencyMs: number;
};

/**
 * Verifikasi 1:1 — jalur utama di tiap gate.
 * Embedding terdaftar dikirim dari Next.js, jadi AI service tidak perlu
 * akses database sama sekali.
 */
export function verifikasiWajah(
  args: { berkas: Berkas; embeddingB64: string },
  opsi?: OpsiPanggil
) {
  const fd = formDenganBerkas("image", args.berkas);
  fd.append("embedding_b64", args.embeddingB64);
  return panggil<HasilVerifikasiWajah>("/v1/face/verify", fd, { timeoutMs: 4000, ...opsi });
}

export type HasilIdentifikasiWajah = {
  ok: boolean;
  alasan?: string;
  /** id galeri yang terpilih, null kalau tidak ada yang melewati ambang. */
  idTerpilih: string | null;
  skor: number | null;
  /** Selisih skor rank-1 dan rank-2. Margin kecil = keputusan rapuh. */
  margin: number | null;
  ambang: number;
  cocok: boolean;
  modelVersi: string;
  latencyMs: number;
};

/**
 * Identifikasi 1:N — CADANGAN saja, dipakai ketika tamu kehilangan QR.
 * Galeri wajib dibatasi (tamu reservasi hari ini) agar ruang pencarian kecil
 * dan FPIR tetap rendah. Dengan puluhan sampai ratusan wajah, perbandingan
 * cosine brute-force di service sudah di bawah 10 ms — tidak perlu FAISS.
 */
export function identifikasiWajah(
  args: {
    berkas: Berkas;
    galeri: Array<{ id: string; embeddingB64: string }>;
    /**
     * Abaikan guard margin antar-kandidat. Dipakai HANYA untuk galeri tertutup
     * satu tiket rombongan (semua kandidat peserta sah dari tiket yang sama),
     * sehingga wajah mirip antar sesama peserta tidak saling menolak. Ambang
     * tetap berlaku. Untuk 1:N terbuka lintas-tiket, biarkan false.
     */
    abaikanMargin?: boolean;
  },
  opsi?: OpsiPanggil
) {
  const fd = formDenganBerkas("image", args.berkas);
  fd.append("galeri", JSON.stringify(args.galeri));
  if (args.abaikanMargin) fd.append("abaikan_margin", "true");
  return panggil<HasilIdentifikasiWajah>("/v1/face/identify", fd, { timeoutMs: 6000, ...opsi });
}

// ───────────────────────────── MODUL 4: DSS TOPSIS ───────────────────────────

export type KandidatDss = {
  id: string;
  /** Nilai mentah per kriteria. Nama kunci harus sama dengan konfigurasi bobot. */
  kriteria: Record<string, number>;
};

export type HasilDss = {
  ok: boolean;
  metode: "TOPSIS";
  bobotVersi: string;
  hasil: Array<{
    id: string;
    skor: number;
    peringkat: number;
    rekomendasi: "DISARANKAN" | "PERTIMBANGKAN" | "TIDAK_DISARANKAN";
    detail: Record<string, { mentah: number; ternormalisasi: number; terbobot: number }>;
  }>;
  latencyMs: number;
};

/**
 * TOPSIS hanya MEREKOMENDASIKAN. Keputusan akhir disimpan terpisah di
 * EvaluasiDss.keputusanKaryawan.
 *
 * Catatan metodologis: TOPSIS membandingkan kandidat satu terhadap yang lain,
 * sehingga skor satu kandidat tunggal tidak punya makna relatif. Untuk
 * penilaian satu reservasi, service memakai titik acuan ideal/anti-ideal tetap
 * dari konfigurasi — lihat ai-service/main.py.
 */
export function skorDss(
  args: { kandidat: KandidatDss[] },
  opsi?: OpsiPanggil
) {
  return panggil<HasilDss>("/v1/dss/score", args, { timeoutMs: 5000, ...opsi });
}

// ──────────────────── MODUL 5: AI ASSISTANT (RAG + LLM) ──────────────────────

export type HasilAsisten = {
  ok: boolean;
  /** Teks jawaban untuk tamu. HANYA field ini yang boleh sampai ke browser. */
  jawaban: string;
  /** Judul + topik chunk yang dipakai. Untuk log backend, bukan untuk tamu. */
  chunkDipakai: Array<{ kode?: string; judul: string; topik: string; skor: number }>;
  /** true kalau pipeline menolak menjawab (di luar cakupan, kutipan tidak valid, pemeriksa menolak). */
  ditolak: boolean;
  /** dijawab | ditolak_retrieval | ditolak_model | ditolak_kutipan | ditolak_pemeriksa | galat_parsing:* ... */
  status?: string;
  /** Otoritas sumber yang dipakai (resmi, operasional, faq, lapangan, sintesis). */
  otoritas?: string[];
  latencyMs: number;
};

export function tanyaAsisten(
  args: {
    pertanyaan: string;
    /** Membatasi chunk yang boleh diambil. "TAMU" tidak menerima data internal. */
    peran: "TAMU" | "KARYAWAN" | "PETUGAS";
    riwayat?: Array<{ dariTamu: boolean; isi: string }>;
  },
  opsi?: OpsiPanggil
) {
  // LLM lokal di CPU: penulis + pemeriksa bisa memakan 10-60 detik (lebih lama bila model
  // baru dimuat). Batas ini sengaja longgar; UI wajib menampilkan indikator mengetik.
  return panggil<HasilAsisten>("/v1/assistant/chat", args, { timeoutMs: 150000, ...opsi });
}

// ─────────────────────────────── Kesehatan ───────────────────────────────────

export type StatusAiService = {
  ok: boolean;
  model: Record<string, string>;
  uptimeDetik: number;
};

export async function cekKesehatanAi(): Promise<StatusAiService | null> {
  try {
    const res = await fetch(`${BASE_URL}/healthz`, {
      headers: API_KEY ? { "X-API-Key": API_KEY } : {},
      cache: "no-store",
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) return null;
    return (await res.json()) as StatusAiService;
  } catch {
    return null;
  }
}

// ────────────────────────── Bantuan konversi embedding ───────────────────────

/** Buffer dari kolom Prisma `Bytes` → base64 untuk dikirim ke AI service. */
export function bufferKeB64(buf: Buffer | Uint8Array): string {
  return Buffer.from(buf).toString("base64");
}

/** base64 dari AI service → Buffer untuk disimpan di kolom Prisma `Bytes`. */
export function b64KeBuffer(b64: string): Buffer {
  return Buffer.from(b64, "base64");
}
