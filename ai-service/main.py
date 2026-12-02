"""
AI Service E-Visitor Management — PT Pupuk Kujang
=================================================

Satu proses FastAPI yang memuat kelima model hasil pengujian dan melayani
Next.js lewat HTTP. Dipisahkan dari Next.js karena dependensi Python-nya berat
dan tidak bisa hidup di proses Node.

Model final yang dipakai (sesuai keputusan dari tahap uji model):
    deteksi e-KTP   : YOLOv10n
    OCR             : PaddleOCR PP-OCRv5_mobile (stock, tanpa fine-tune)
    wajah           : InsightFace buffalo_l (ArcFace)
    DSS             : TOPSIS
    AI Assistant    : RAG + LLM + prompt engineering

Prinsip yang dijaga berkas ini:

  1. STATELESS. Tidak ada koneksi database. Embedding dikirim bolak-balik
     sebagai base64, jadi service bisa di-restart kapan saja tanpa kehilangan
     apa pun kecuali cache di memori.

  2. MODEL DIMUAT SEKALI. Semuanya di `lifespan`, lalu di-warm-up dengan
     gambar dummy. Tanpa warm-up, permintaan pertama bisa 5–15 detik karena
     alokasi memori dan kompilasi kernel — di gate itu artinya petugas
     menganggap sistem rusak.

  3. SEMUA AMBANG DARI ENVIRONMENT. Nilainya berasal dari hasil pengujian
     Anda dan harus bisa dikutip di Bab III tanpa membaca kode.

Menjalankan:
    uvicorn main:app --host 127.0.0.1 --port 8001 --workers 1

PENTING soal --workers: tiap worker memuat SELURUH model sendiri. Dengan
buffalo_l + PaddleOCR + YOLO, satu worker memakai sekitar 1,5–2,5 GB RAM.
Gunakan 1 worker (2 maksimal di mesin 8 GB).
"""

from __future__ import annotations

from dotenv import load_dotenv
load_dotenv()

import base64
import io
import json
import logging
import os
import re
import time
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Literal

import cv2
import numpy as np
from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, UploadFile
from pydantic import BaseModel, Field

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
log = logging.getLogger("ai-service")


# ═══════════════════════════════ KONFIGURASI ════════════════════════════════
# Semua nilai di bawah adalah bagian dari konfigurasi final sistem.
# Ganti nilai default dengan hasil pengujian Anda, lalu kutip dari .env.

AKAR = Path(__file__).resolve().parent
DIR_MODEL = Path(os.getenv("DIR_MODEL", AKAR / "models"))

API_KEY = os.getenv("AI_SERVICE_API_KEY", "")

# ── Modul 1: deteksi e-KTP (YOLOv10n) ──
YOLO_BOBOT = os.getenv("YOLO_BOBOT", str(DIR_MODEL / "yolov10n-ktp.pt"))
YOLO_CONF = float(os.getenv("YOLO_CONF", "0.35"))
YOLO_IOU = float(os.getenv("YOLO_IOU", "0.45"))
YOLO_IMGSZ = int(os.getenv("YOLO_IMGSZ", "960"))
YOLO_VERSI = os.getenv("YOLO_VERSI", "yolov10n-ktp-v6")
# Bila deteksi orientasi asli sudah seyakin ini, lewati TTA rotasi (hemat waktu).
# Di bawah ini (atau 0 box) → coba putar 90°CW/CCW/180° dan pilih yang terbaik.
YOLO_TTA_TRIGGER = float(os.getenv("YOLO_TTA_TRIGGER", "0.60"))
# Margin crop: sedikit lebih luas dari bounding box, agar teks di tepi kartu
# tidak terpotong saat box sedikit ketat.
CROP_MARGIN = float(os.getenv("CROP_MARGIN", "0.02"))

# ── Modul 2: OCR (PaddleOCR) ──
OCR_BAHASA = os.getenv("OCR_BAHASA", "en")  # NIK & nama KTP memakai alfabet latin
OCR_VERSI = os.getenv("OCR_VERSI", "PP-OCRv5_mobile")
# Engine OCR: "easy" (EasyOCR) atau "paddle" (PaddleOCR, model notebook).
# Default "easy": pada Mac Air M1 inferensi pertama PaddleOCR sangat lambat
# (>menit), tidak memenuhi batas <10 dtk/panggilan. Di server GPU/x86 set
# OCR_ENGINE=paddle untuk memakai PaddleOCR; EasyOCR tetap sebagai fallback
# bila PaddleOCR gagal dimuat.
OCR_ENGINE = os.getenv("OCR_ENGINE", "easy").strip().lower()
OCR_CONF_MIN = float(os.getenv("OCR_CONF_MIN", "0.80"))

# ── Praproses KTP (deskew + perbaikan gelap/buram sebelum OCR) ──
# Ambang kecerahan rata-rata (0-255): di bawah ini → CLAHE untuk gambar gelap.
OCR_GELAP_AMBANG = float(os.getenv("OCR_GELAP_AMBANG", "110"))
# Varians Laplacian: di bawah ini (tapi tidak ekstrem) → unsharp mask ringan.
OCR_BLUR_AMBANG = float(os.getenv("OCR_BLUR_AMBANG", "150"))
# Batas koreksi kemiringan (derajat) agar deskew tidak salah memutar kartu.
DESKEW_MAKS_DERAJAT = float(os.getenv("DESKEW_MAKS_DERAJAT", "25"))

# ── Modul 3: wajah (InsightFace buffalo_l) ──
WAJAH_PAKET = os.getenv("WAJAH_PAKET", "buffalo_l")
WAJAH_DET_SIZE = int(os.getenv("WAJAH_DET_SIZE", "640"))
# Ambang cosine hasil pengujian Anda. JANGAN diubah tanpa menguji ulang —
# angka ini yang menentukan FAR/FRR sistem.
WAJAH_AMBANG_1TO1 = float(os.getenv("WAJAH_AMBANG_1TO1", "0.45"))
# Ambang 1:N dibuat lebih ketat: ruang pencarian lebih besar, jadi peluang
# salah kenal lebih tinggi pada ambang yang sama.
WAJAH_AMBANG_1TON = float(os.getenv("WAJAH_AMBANG_1TON", "0.55"))
# Selisih minimum skor rank-1 dan rank-2. Margin tipis berarti dua orang
# sama-sama mirip — lebih baik ditolak dan dialihkan ke verifikasi manual.
WAJAH_MARGIN_MIN = float(os.getenv("WAJAH_MARGIN_MIN", "0.05"))
# Quality gate enrollment
WAJAH_MIN_PIKSEL = int(os.getenv("WAJAH_MIN_PIKSEL", "80"))     # lebar bbox minimum
WAJAH_MIN_DET_SKOR = float(os.getenv("WAJAH_MIN_DET_SKOR", "0.60"))
WAJAH_MIN_KETAJAMAN = float(os.getenv("WAJAH_MIN_KETAJAMAN", "40.0"))  # varians Laplacian

# ── Modul 4: DSS TOPSIS ──
BOBOT_VERSI = os.getenv("DSS_BOBOT_VERSI", "topsis-v1")

# ── Modul 5: AI Assistant ──
DIR_INDEX = Path(os.getenv("DIR_INDEX", AKAR / "index"))
MODEL_EMBEDDING = os.getenv("MODEL_EMBEDDING", "paraphrase-multilingual-MiniLM-L12-v2")
RAG_TOP_K = int(os.getenv("RAG_TOP_K", "4"))
RAG_AMBANG_MIRIP = float(os.getenv("RAG_AMBANG_MIRIP", "0.35"))
LLM_BASE_URL = os.getenv("LLM_BASE_URL", "https://api.openai.com/v1")
LLM_API_KEY = os.getenv("LLM_API_KEY", "")
LLM_MODEL = os.getenv("LLM_MODEL", "gpt-4o-mini")
LLM_TEMPERATURE = float(os.getenv("LLM_TEMPERATURE", "0.2"))
LLM_MAKS_TOKEN = int(os.getenv("LLM_MAKS_TOKEN", "400"))


# ═══════════════════════════ KRITERIA DSS (TOPSIS) ══════════════════════════
# Sumber tunggal: config/model_topsis.json (hasil penelitian: kriteria, jenis,
# bobot AHP, skala, ambang, pemetaan departemen -> area). Jangan ubah angka di
# sini; ubah JSON-nya, supaya angka laporan = angka produksi.
import json

DSS_CONFIG = Path(os.getenv("DSS_CONFIG", AKAR / "config" / "model_topsis.json"))

with open(DSS_CONFIG, encoding="utf-8") as _f:
    _CFG_DSS: dict[str, Any] = json.load(_f)

KRITERIA: dict[str, dict[str, Any]] = {
    k: {
        "arah": "benefit" if j == "benefit" else "cost",
        "bobot": float(_CFG_DSS["bobot"][k]),
        "batas": (float(_CFG_DSS["skala_min"][k]), float(_CFG_DSS["skala_maks"][k])),
    }
    for k, j in zip(_CFG_DSS["kriteria"], _CFG_DSS["jenis"])
}
PEMETAAN_AREA: dict[str, int] = _CFG_DSS["pemetaan_departemen_area"]

# Ambang penggolongan skor menjadi rekomendasi (hijau / kuning / merah).
DSS_AMBANG_DISARANKAN = float(_CFG_DSS["ambang_hijau"])
DSS_AMBANG_PERTIMBANGKAN = float(_CFG_DSS["ambang_kuning"])


# ═════════════════════════════ PROMPT ASSISTANT ═════════════════════════════
# Inilah bagian "prompt engineering" dari modul AI Assistant: aturan yang
# mengunci instruksi, konteks, dan format jawaban.
#
# Aturan privasi ditulis eksplisit di sini, DAN ditegakkan lagi di lapisan
# retrieval (chunk internal tidak masuk kandidat untuk penanya TAMU). Dua
# lapis, karena mengandalkan kepatuhan LLM saja terlalu rapuh.

PROMPT_SISTEM_TAMU = """Anda adalah asisten informasi kunjungan PT Pupuk Kujang Cikampek.

ATURAN YANG TIDAK BOLEH DILANGGAR:
1. Jawab HANYA berdasarkan KONTEKS yang diberikan. Jika konteks tidak memuat
   jawabannya, katakan bahwa Anda belum memiliki informasi tersebut dan
   arahkan penanya menghubungi petugas resepsionis. Jangan pernah mengarang.
2. JANGAN menyebutkan departemen, gedung tempat bertugas, nomor telepon,
   email, atau jadwal kerja karyawan mana pun. Jika ditanya, jelaskan bahwa
   informasi internal karyawan tidak dapat diberikan, lalu arahkan ke
   resepsionis.
3. JANGAN menyebutkan data tamu lain, nomor identitas, atau isi dokumen
   internal.
4. Jangan menyebut keberadaan "konteks", "dokumen", "potongan teks", atau
   sistem di belakang Anda. Jawab seperti petugas informasi yang memang tahu.

FORMAT JAWABAN:
- Bahasa Indonesia yang sopan dan ringkas, maksimal 4 kalimat.
- Jika jawabannya berupa langkah-langkah, gunakan daftar bernomor singkat.
- Jangan menambahkan sapaan panjang atau penutup berbunga-bunga.
"""

JAWABAN_TOLAK = (
    "Maaf, saya belum memiliki informasi mengenai hal tersebut. "
    "Untuk pertanyaan ini, silakan menghubungi petugas resepsionis "
    "PT Pupuk Kujang agar dapat dibantu lebih lanjut."
)


# ═══════════════════════════════ SKEMA DATA ═════════════════════════════════

class RespScanKtp(BaseModel):
    ok: bool
    alasan: str | None = None
    nama: str | None = None
    nik: str | None = None
    confNama: float | None = None
    confNik: float | None = None
    skorDeteksi: float | None = None
    cropB64: str | None = None
    modelDeteksi: str = YOLO_VERSI
    modelOcr: str = OCR_VERSI
    latencyMs: int = 0


class RespEmbedWajah(BaseModel):
    ok: bool
    alasan: str | None = None
    embeddingB64: str | None = None
    dimensi: int = 512
    kualitas: float | None = None
    modelVersi: str = WAJAH_PAKET
    latencyMs: int = 0


class RespVerifikasiWajah(BaseModel):
    ok: bool
    alasan: str | None = None
    skor: float | None = None
    ambang: float = WAJAH_AMBANG_1TO1
    cocok: bool = False
    modelVersi: str = WAJAH_PAKET
    latencyMs: int = 0


class RespIdentifikasiWajah(BaseModel):
    ok: bool
    alasan: str | None = None
    idTerpilih: str | None = None
    skor: float | None = None
    margin: float | None = None
    ambang: float = WAJAH_AMBANG_1TON
    cocok: bool = False
    modelVersi: str = WAJAH_PAKET
    latencyMs: int = 0


class KandidatDss(BaseModel):
    id: str
    kriteria: dict[str, float]


class ReqDss(BaseModel):
    kandidat: list[KandidatDss] = Field(min_length=1)


class BarisHasilDss(BaseModel):
    id: str
    skor: float
    peringkat: int
    rekomendasi: Literal["DISARANKAN", "PERTIMBANGKAN", "TIDAK_DISARANKAN"]
    detail: dict[str, dict[str, float]]


class RespDss(BaseModel):
    ok: bool = True
    metode: Literal["TOPSIS"] = "TOPSIS"
    bobotVersi: str = BOBOT_VERSI
    hasil: list[BarisHasilDss]
    latencyMs: int = 0


class PesanRiwayat(BaseModel):
    dariTamu: bool
    isi: str


class ReqAsisten(BaseModel):
    pertanyaan: str
    peran: Literal["TAMU", "KARYAWAN", "PETUGAS"] = "TAMU"
    riwayat: list[PesanRiwayat] = Field(default_factory=list)


class ChunkDipakai(BaseModel):
    judul: str
    topik: str
    skor: float


class RespAsisten(BaseModel):
    ok: bool = True
    jawaban: str
    chunkDipakai: list[ChunkDipakai] = Field(default_factory=list)
    ditolak: bool = False
    latencyMs: int = 0


# ═══════════════════════════ PENAMPUNG MODEL ════════════════════════════════

class Model:
    """Wadah model yang dimuat sekali seumur proses."""

    yolo: Any = None
    ocr: Any = None            # EasyOCR (fallback & default di hardware lambat)
    ocr_paddle: Any = None     # PaddleOCR (opsional, engine notebook)
    ocr_engine: str = "easy"   # "paddle" bila PaddleOCR berhasil dimuat & dipilih
    wajah: Any = None
    embedder: Any = None
    rag_vektor: np.ndarray | None = None
    rag_chunk: list[dict[str, Any]] = []
    waktu_mulai: float = 0.0


M = Model()


@asynccontextmanager
async def lifespan(app: FastAPI):
    M.waktu_mulai = time.time()
    log.info("Memuat model...")

    # ── YOLOv10n ──
    try:
        from ultralytics import YOLO

        if not Path(YOLO_BOBOT).exists():
            log.error("Bobot YOLO tidak ditemukan di %s", YOLO_BOBOT)
        else:
            M.yolo = YOLO(YOLO_BOBOT)
            log.info("YOLO dimuat: %s", YOLO_BOBOT)
    except Exception as e:  # noqa: BLE001
        log.exception("Gagal memuat YOLO: %s", e)

    # ── OCR: EasyOCR selalu dimuat (fallback & default). ──
    # EasyOCR dipilih default karena PaddleOCR lambat di Mac Air M1; di server
    # GPU/x86 set OCR_ENGINE=paddle untuk memakai model notebook.
    try:
        import easyocr
        M.ocr = easyocr.Reader(['id', 'en'], gpu=False, verbose=False)
        log.info("EasyOCR dimuat (bahasa: id, en)")
    except Exception as e:
        log.exception("Gagal memuat EasyOCR: %s", e)

    # ── PaddleOCR (opsional, EAGER) — hanya bila OCR_ENGINE=paddle. ──
    if OCR_ENGINE == "paddle":
        t_paddle = time.time()
        try:
            from paddleocr import PaddleOCR

            M.ocr_paddle = PaddleOCR(use_angle_cls=False, lang=OCR_BAHASA, show_log=False)
            # Warm-up WAJIB di sini: PaddleOCR 2.x mengunduh/menginisialisasi model
            # det+rec pada panggilan .ocr() PERTAMA, bukan saat konstruksi. Dilakukan
            # eager agar permintaan pertama operator tidak menanggung biaya itu.
            try:
                M.ocr_paddle.ocr(np.full((64, 256, 3), 255, dtype=np.uint8), cls=False)
            except Exception as e:  # noqa: BLE001
                log.warning("Warm-up PaddleOCR gagal: %s", e)
            M.ocr_engine = "paddle"
            log.info("PaddleOCR dimuat & jadi engine utama (%.1f dtk).", time.time() - t_paddle)
        except Exception as e:  # noqa: BLE001
            log.exception("Gagal memuat PaddleOCR, fallback ke EasyOCR: %s", e)
            M.ocr_paddle = None
            M.ocr_engine = "easy"

    # ── InsightFace buffalo_l ──
    try:
        from insightface.app import FaceAnalysis

        M.wajah = FaceAnalysis(
            name=WAJAH_PAKET,
            allowed_modules=["detection", "recognition"],
            providers=["CPUExecutionProvider"],
        )
        # ctx_id=-1 memaksa CPU. Ganti ke 0 bila nanti ada GPU.
        M.wajah.prepare(ctx_id=-1, det_size=(WAJAH_DET_SIZE, WAJAH_DET_SIZE))
        log.info("InsightFace dimuat: %s", WAJAH_PAKET)
    except Exception as e:  # noqa: BLE001
        log.exception("Gagal memuat InsightFace: %s", e)

    # ── Index RAG + model embedding ──
    try:
        log.info("Mulai muat index RAG...")
        muat_index_rag()
        log.info("Index RAG siap.")
    except Exception as e:  # noqa: BLE001
        log.warning("Index RAG belum tersedia (%s). Jalankan build_index.py.", e)

    # ── Warm-up ──
    # Satu inferensi dummy pada tiap model, supaya permintaan pertama dari
    # petugas tidak menanggung biaya inisialisasi.
    if os.getenv("WARM_UP", "0") == "1":
        dummy = np.full((480, 640, 3), 220, dtype=np.uint8)
        try:
            log.info("  warm-up YOLO...")
            if M.yolo is not None:
                M.yolo.predict(dummy, conf=YOLO_CONF, imgsz=YOLO_IMGSZ, verbose=False)
            log.info("  warm-up OCR...")
            if M.ocr is not None:
                jalankan_ocr(dummy)
            log.info("  warm-up wajah...")
            if M.wajah is not None:
                M.wajah.get(dummy)
            log.info("Warm-up selesai dalam %.1f detik", time.time() - M.waktu_mulai)
        except Exception as e:  # noqa: BLE001
            log.warning("Warm-up tidak sempurna: %s", e)
    else:
        log.info("Warm-up dilewati (set WARM_UP=1 di .env untuk mengaktifkan).")

    yield
    log.info("AI service berhenti.")


app = FastAPI(title="E-Visitor AI Service", version="1.0.0", lifespan=lifespan)


# ═══════════════════════════════ KEAMANAN ═══════════════════════════════════

async def wajib_api_key(x_api_key: str | None = Header(default=None)) -> None:
    """
    Service ini TIDAK boleh terekspos ke internet. API key adalah lapis kedua
    setelah pembatasan jaringan (bind 127.0.0.1 atau jaringan Docker internal).
    """
    if not API_KEY:
        return  # dibiarkan terbuka saat pengembangan lokal
    if x_api_key != API_KEY:
        raise HTTPException(status_code=401, detail="API key tidak valid")


# ═══════════════════════════════ UTILITAS ═══════════════════════════════════

def baca_gambar(isi: bytes) -> np.ndarray:
    """
    Decode byte menjadi array BGR — format yang diharapkan OpenCV,
    PaddleOCR, dan InsightFace.

    PENTING untuk uji paritas: urutan kanal di sini harus sama dengan yang
    dipakai di notebook saat pengujian model. Kalau notebook memakai PIL
    (RGB) dan service memakai cv2 (BGR), skor kemiripan wajah akan berbeda
    tanpa pesan error apa pun.
    """
    # Jalur utama: PIL agar EXIF Orientation & HEIC/HEIF tertangani. Foto HP
    # sering menyimpan rotasi di tag EXIF; cv2.imdecode mengabaikannya sehingga
    # gambar (terutama KTP portrait) ter-putar 90° dan gagal terdeteksi.
    _daftarkan_heif()
    try:
        from PIL import Image, ImageOps
        with Image.open(io.BytesIO(isi)) as im:
            im = ImageOps.exif_transpose(im)  # luruskan sesuai EXIF (no-op bila tak ada)
            rgb = np.array(im.convert("RGB"))
        # WAJIB BGR: urutan kanal harus sama dengan jalur cv2 agar skor wajah
        # (InsightFace) tidak bergeser tanpa pesan error.
        return cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
    except Exception as e:
        log.warning("Baca via PIL gagal (%s); fallback cv2.imdecode tanpa EXIF", e)

    buf = np.frombuffer(isi, dtype=np.uint8)
    img = cv2.imdecode(buf, cv2.IMREAD_COLOR)  # menghasilkan BGR
    if img is None:
        raise HTTPException(status_code=400, detail="Berkas gambar tidak dapat dibaca")
    return img


_HEIF_TERDAFTAR = False


def _daftarkan_heif() -> None:
    """Daftarkan opener HEIC/HEIF ke PIL sekali saja (foto iPhone)."""
    global _HEIF_TERDAFTAR
    if _HEIF_TERDAFTAR:
        return
    try:
        import pillow_heif
        pillow_heif.register_heif_opener()
    except Exception as e:
        log.info("pillow-heif tidak tersedia; HEIC mungkin tak terbaca: %s", e)
    _HEIF_TERDAFTAR = True


def ms_sejak(mulai: float) -> int:
    return int((time.time() - mulai) * 1000)


def ketajaman(img: np.ndarray) -> float:
    """Varians Laplacian — ukuran sederhana untuk mendeteksi foto blur."""
    abu = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    return float(cv2.Laplacian(abu, cv2.CV_64F).var())


def deskew_ktp(crop: np.ndarray, maks_derajat: float = DESKEW_MAKS_DERAJAT) -> np.ndarray:
    """
    Tegakkan crop KTP yang miring. Sudut kemiringan diperkirakan dari sebaran
    piksel teks (threshold Otsu + minAreaRect), lalu crop diputar via warpAffine.
    Koreksi dibatasi ±maks_derajat agar deteksi sudut yang meleset tidak malah
    memutar kartu jauh (dipakai ±15° untuk sisa kemiringan setelah orientasi 90°
    dibetulkan).
    """
    if crop is None or crop.size == 0:
        return crop
    try:
        gray = cv2.cvtColor(crop, cv2.COLOR_BGR2GRAY)
        thr = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)[1]
        coords = np.column_stack(np.where(thr > 0))
        if coords.shape[0] < 50:
            return crop
        sudut = cv2.minAreaRect(coords.astype(np.float32))[-1]
        # Normalisasi ke rentang (-45, 45]: konvensi sudut minAreaRect bervariasi.
        if sudut < -45:
            sudut = 90 + sudut
        elif sudut > 45:
            sudut = sudut - 90
        koreksi = -sudut
        if abs(koreksi) < 0.5 or abs(koreksi) > maks_derajat:
            return crop  # terlalu kecil (tak perlu) atau terlalu besar (kemungkinan salah)
        h, w = crop.shape[:2]
        M = cv2.getRotationMatrix2D((w / 2, h / 2), koreksi, 1.0)
        return cv2.warpAffine(
            crop, M, (w, h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE
        )
    except Exception as e:
        log.warning("deskew_ktp gagal, pakai crop asli: %s", e)
        return crop


def tingkatkan_untuk_ocr(crop: np.ndarray) -> np.ndarray:
    """
    Perbaiki crop untuk GELAP/BURAM sebelum OCR — ringan, bukan agresif:
      - gelap  → CLAHE (kontras lokal) pada channel L (LAB), warna tetap.
      - buram sedang → unsharp mask ringan.
    Buram parah tetap tidak dijamin terbaca.
    """
    if crop is None or crop.size == 0:
        return crop
    out = crop
    try:
        gray = cv2.cvtColor(crop, cv2.COLOR_BGR2GRAY)
        kecerahan = float(gray.mean())
        tajam = float(cv2.Laplacian(gray, cv2.CV_64F).var())

        if kecerahan < OCR_GELAP_AMBANG:
            lab = cv2.cvtColor(out, cv2.COLOR_BGR2LAB)
            l, a, b = cv2.split(lab)
            clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
            l = clahe.apply(l)
            out = cv2.cvtColor(cv2.merge((l, a, b)), cv2.COLOR_LAB2BGR)

        # Unsharp hanya untuk buram SEDANG (ada tekstur tapi kurang tajam);
        # yang sangat buram (tajam sangat kecil) tidak dipaksa.
        if 20.0 < tajam < OCR_BLUR_AMBANG:
            kabur = cv2.GaussianBlur(out, (0, 0), 3)
            out = cv2.addWeighted(out, 1.5, kabur, -0.5, 0)

        return out
    except Exception as e:
        log.warning("tingkatkan_untuk_ocr gagal, pakai crop asli: %s", e)
        return crop


# ═════════════════════ MODUL 1 + 2: DETEKSI KTP & OCR ═══════════════════════

def _baris_dari_bbox(bbox, teks, skor) -> dict | None:
    """Bentuk satu baris OCR {teks,skor,y,x_left,x_right} dari bbox 4-titik."""
    if not teks or not str(teks).strip():
        return None
    ys = [p[1] for p in bbox]
    xs = [p[0] for p in bbox]
    return {
        "teks": str(teks).strip(),
        "skor": float(skor),
        "y": sum(ys) / len(ys),
        "x_left": min(xs),
        "x_right": max(xs),
    }


def _ocr_easy(img: np.ndarray) -> list[dict]:
    """OCR dengan EasyOCR → list baris (belum terurut)."""
    try:
        hasil = M.ocr.readtext(
            img, detail=1, paragraph=False,
            text_threshold=0.5, low_text=0.3,
        )
    except Exception as e:
        log.warning("EasyOCR gagal: %s", e)
        return []

    baris: list[dict] = []
    for item in hasil:
        try:
            bbox, teks, skor = item
            b = _baris_dari_bbox(bbox, teks, skor)
            if b is not None:
                baris.append(b)
        except (IndexError, TypeError, ValueError):
            continue
    return baris


def _ocr_paddle(img: np.ndarray) -> list[dict]:
    """OCR dengan PaddleOCR → list baris (belum terurut). Format sama dgn EasyOCR."""
    try:
        hasil = M.ocr_paddle.ocr(img, cls=False)
    except Exception as e:
        log.warning("PaddleOCR gagal: %s", e)
        return []

    baris: list[dict] = []
    # paddleocr 2.x: hasil = [ [ [box, (teks, skor)], ... ] ] (satu gambar).
    blok = hasil[0] if hasil else None
    for item in (blok or []):
        try:
            bbox = item[0]
            teks, skor = item[1][0], item[1][1]
            b = _baris_dari_bbox(bbox, teks, skor)
            if b is not None:
                baris.append(b)
        except (IndexError, TypeError, ValueError):
            continue
    return baris


def jalankan_ocr(img: np.ndarray) -> list[dict]:
    """
    Jalankan OCR (engine aktif: PaddleOCR bila dipilih & termuat, selain itu
    EasyOCR) dan kembalikan list dict dengan info posisi bbox, terurut
    top-to-bottom lalu left-to-right. Dipakai juga oleh normalisasi_orientasi_90,
    jadi engine mana pun otomatis ikut langkah normalisasi orientasi.
    """
    if M.ocr is None and M.ocr_paddle is None:
        return []

    MAKS_LEBAR = 1280
    if img.shape[1] > MAKS_LEBAR:
        skala = MAKS_LEBAR / img.shape[1]
        img = cv2.resize(
            img,
            (MAKS_LEBAR, int(img.shape[0] * skala)),
            interpolation=cv2.INTER_AREA,
        )

    if M.ocr_engine == "paddle" and M.ocr_paddle is not None:
        baris = _ocr_paddle(img)
        if not baris and M.ocr is not None:
            # Fallback runtime ke EasyOCR bila Paddle tak menghasilkan apa pun.
            baris = _ocr_easy(img)
    else:
        baris = _ocr_easy(img)

    baris.sort(key=lambda r: (r["y"], r["x_left"]))
    return baris


# Koreksi kesalahan baca yang paling sering terjadi pada deretan angka.
PETA_ANGKA = str.maketrans({"O": "0", "o": "0", "D": "0", "Q": "0",
                            "I": "1", "l": "1", "|": "1",
                            "Z": "2", "S": "5", "s": "5",
                            "B": "8", "G": "6", "b": "6"})


# Kode provinsi Kemendagri (11–96, dengan beberapa lompatan). Dipakai untuk
# validasi struktural NIK dan koreksi konfusi digit yang konservatif.
KODE_PROVINSI_NIK = frozenset({
    11, 12, 13, 14, 15, 16, 17, 18, 19, 21,
    31, 32, 33, 34, 35, 36,
    51, 52, 53,
    61, 62, 63, 64, 65,
    71, 72, 73, 74, 75, 76,
    81, 82,
    91, 92, 93, 94, 95, 96,
})


def _nik_terstruktur_valid(nik: str | None) -> bool:
    """
    Validasi struktur NIK: 16 digit, kode provinsi dikenal, tanggal lahir
    (DD 01–31, atau 41–71 untuk perempuan = +40), bulan 01–12.
    Tidak menjamin NIK benar-benar ada — hanya menyaring hasil OCR yang mustahil.
    """
    if not nik or len(nik) != 16 or not nik.isdigit():
        return False
    prov = int(nik[0:2])
    dd = int(nik[6:8])
    mm = int(nik[8:10])
    urut = int(nik[12:16])
    if prov not in KODE_PROVINSI_NIK:
        return False
    tgl = dd - 40 if dd > 40 else dd
    if tgl < 1 or tgl > 31:
        return False
    if mm < 1 or mm > 12:
        return False
    if urut == 0:
        return False
    return True


def _pasca_proses_nik(nik: str | None, conf: float | None) -> tuple[str | None, float | None]:
    """
    Koreksi konfusi digit yang KONSERVATIF + penandaan NIK mencurigakan.

    Pola error dominan di lapangan (deployment Cikampek/Jawa Barat): digit
    provinsi '3' terbaca '9' (Jawa Barat "32.." → "92..").

    Catatan struktural: setiap kode provinsi Jabar "3X" (31–36) punya pasangan
    "9X" (91–96 = Papua) yang JUGA valid, sehingga kasus 32→92 selalu "ambigu"
    secara struktur. Mengikuti aturan: koreksi digit pertama '9' → '3' bila versi
    '3' lolos struktur (provinsi + tanggal + bulan). Karena ini bisa salah untuk
    tamu Papua yang langka, confidence DITURUNKAN (<0.80) agar lapisan atas
    menandainya "perlu dicek" lewat ambang confidence yang sudah ada — operator
    bisa membatalkan koreksi untuk kasus Papua. Tidak ada field baru pada kontrak.
    """
    if not nik or len(nik) != 16 or not nik.isdigit():
        return nik, conf

    c = conf if conf is not None else 0.5

    if nik[0] == "9":
        nik3 = "3" + nik[1:]
        if _nik_terstruktur_valid(nik3):
            # Koreksi ke pola dominan Jabar, tapi tandai agar diverifikasi operator.
            return nik3, min(c, 0.55)
        # Versi '3' tak masuk akal → jangan ubah membabi buta.

    # Tandai bila struktur akhir tetap tidak masuk akal.
    if not _nik_terstruktur_valid(nik):
        return nik, min(c, 0.5)
    return nik, conf


def ekstrak_nik(baris: list[dict]) -> tuple[str | None, float | None]:
    """Cari NIK lalu jalankan pasca-proses konservatif (lihat _pasca_proses_nik)."""
    nik, conf = _ekstrak_nik_mentah(baris)
    return _pasca_proses_nik(nik, conf)


def _ekstrak_nik_mentah(baris: list[dict]) -> tuple[str | None, float | None]:
    """
    Cari NIK dengan tiga strategi.
    """
    # Strategi 1: 16 digit utuh dalam satu baris
    for b in baris:
        bersih = re.sub(r"[\s.\-:]", "", b["teks"])
        cocok = re.search(r"(\d{16})", bersih)
        if cocok:
            return cocok.group(1), b["skor"]

    # Strategi 2: gabung semua digit di area kanan label NIK
    label_nik = None
    for b in baris:
        if re.match(r"^NIK\b", b["teks"].upper().strip()):
            label_nik = b
            break

    if label_nik is not None:
        y_nik = label_nik["y"]
        x_cutoff = label_nik["x_right"]
        kandidat_digit = []
        for b in baris:
            if b["x_left"] < x_cutoff - 20:
                continue
            if abs(b["y"] - y_nik) > 200:
                continue
            digits = re.sub(r"\D", "", b["teks"])
            if digits:
                kandidat_digit.append((b["y"], b["x_left"], digits, b["skor"]))

        kandidat_digit.sort(key=lambda t: (t[0], t[1]))
        semua_digit = "".join(d for _, _, d, _ in kandidat_digit)
        cocok = re.search(r"(\d{16})", semua_digit)
        if cocok:
            avg_skor = sum(s for _, _, _, s in kandidat_digit) / max(1, len(kandidat_digit))
            return cocok.group(1), avg_skor * 0.8

    # Strategi 3: koreksi huruf mirip digit
    PETA = str.maketrans({
        "O": "0", "o": "0", "D": "0", "Q": "0",
        "I": "1", "l": "1", "|": "1",
        "Z": "2", "z": "2", "S": "5", "s": "5",
        "G": "6", "B": "8",
    })
    for b in baris:
        bersih = re.sub(r"[\s.\-:]", "", b["teks"]).translate(PETA)
        cocok = re.search(r"(\d{16})", bersih)
        if cocok:
            return cocok.group(1), 0.3

    return None, None


KATA_BUKAN_NAMA = {
    # Label field
    "NIK", "NAMA", "TEMPAT", "TGL", "LAHIR", "JENIS", "KELAMIN", "ALAMAT",
    "RT", "RW", "KEL", "DESA", "KECAMATAN", "AGAMA", "STATUS", "PERKAWINAN",
    "PEKERJAAN", "KEWARGANEGARAAN", "BERLAKU", "HINGGA", "GOL", "DARAH",
    "PROVINSI", "KABUPATEN", "KOTA", "REPUBLIK", "INDONESIA",
    # Nilai jenis kelamin
    "LAKI-LAKI", "LAKI", "PEREMPUAN",
    # Isi field agama
    "ISLAM", "KRISTEN", "KATHOLIK", "KATOLIK", "HINDU", "BUDDHA", "BUDHA", "KHONGHUCU",
    # Isi field status kawin
    "KAWIN", "BELUM", "BELUM KAWIN", "CERAI", "CERAI HIDUP", "CERAI MATI",
    # Isi field kewarganegaraan
    "WNI", "WNA",
    # Isi field berlaku
    "SEUMUR HIDUP",
    # Isi field pekerjaan yang umum di KTP ibu rumah tangga, pelajar, dll
    "MENGURUS RUMAH TANGGA", "IBU RUMAH TANGGA",
    "PELAJAR", "MAHASISWA", "PELAJAR/MAHASISWA", "PELAJAR MAHASISWA",
    "KARYAWAN SWASTA", "KARYAWAN", "WIRASWASTA",
    "PEGAWAI NEGERI SIPIL", "PNS",
    "PETANI", "NELAYAN", "BURUH", "BURUH HARIAN LEPAS",
    "GURU", "DOSEN", "PERAWAT", "BIDAN", "PEDAGANG",
    "BELUM/TIDAK BEKERJA", "BELUM TIDAK BEKERJA", "TIDAK BEKERJA",
    "PENSIUNAN",
}


def _validasi_nama(k: str | None) -> bool:
    """Pastikan kandidat bukan header KTP atau label field."""
    if not k or len(k) < 3 or len(k) > 60:
        return False
    if any(c.isdigit() for c in k):
        return False
    if k in KATA_BUKAN_NAMA:
        return False
    # Blacklist substring (menangkap OCR yang membelah atau menyatukan kata)
    SUBSTRING_TOLAK = [
        "PROVIN", "KABUPAT", "KABUPA", "KECAMAT", "KELURAH",
        "REPUBL", "INDONESI", "JAKART", "BANDUN", "BINJAI",
        "SUMATER", "SULAWES", "KALIMAN", "MALUK", "PAPUA",
        "JAWA", "BALI", "ACEH", "RIAU",
        "MENGURUS", "RUMAH", "TANGGA",
        "KAWIN", "BERLAKU", "SEUMUR", "HIDUP",
        "ISLAM", "KRISTEN", "KATHOLI", "KATOLI", "HINDU", "BUDDHA", "BUDHA",
    ]
    ku = k.upper()
    for s in SUBSTRING_TOLAK:
        if s in ku:
            return False
    # Setiap kata harus bukan label field
    for kata in k.split():
        if kata in KATA_BUKAN_NAMA:
            return False
    return True


def ekstrak_nama(baris: list[dict]) -> tuple[str | None, float | None]:
    """
    Cari nama dengan jangkar baris NIK (label di kolom kiri, nilai di kolom kanan).
    Nama = baris pertama di bawah NIK dan di atas baris Tempat/Tgl Lahir.
    """
    if not baris:
        return None, None

    lebar = max(b["x_right"] for b in baris)
    batas_kolom = 0.15 * lebar  # label ada di kiri batas ini, nilai di kanan

    def banyak_digit(t: str) -> int:
        return sum(c.isdigit() for c in t)

    def adalah_tanggal(t: str) -> bool:
        return banyak_digit(t) >= 4 or bool(re.search(r"\d{2}\D?\d{2}\D?\d{2,4}", t))

    def adalah_label_lain(t: str) -> bool:
        tu = t.upper()
        return any(k in tu for k in [
            "TEMPAT", "LAHIR", "JENIS", "KELAMIN", "GOL",
            "ALAMAT", "AGAMA", "STATUS", "KAWIN", "PEKERJAAN",
            "KEWARGA", "BERLAKU", "HINGGA", "KECAMATAN",
            "RT/RW", "RT RW", "KEL/DESA", "KEL DESA",
        ])

    def header(t: str) -> bool:
        return any(h in t.upper() for h in ["PROVIN", "KABUPAT", "KABUPA", "REPUBL"])

    # ── Jangkar 1: label NIK di kolom kiri; jangkar 2: baris angka NIK ──
    y_awal = None
    for b in baris:
        if b["x_left"] < batas_kolom and b["teks"].upper().strip().startswith("NIK"):
            y_awal = b["y"]
            break
    if y_awal is None:
        for b in baris:
            if banyak_digit(b["teks"]) >= 12:
                y_awal = b["y"]
                break

    # ── Jangkar 3: label 'Nama' di kolom kiri (cadangan) ──
    if y_awal is None:
        for b in baris:
            k = b["teks"].upper().strip().replace(":", "")
            if b["x_left"] < batas_kolom and 2 <= len(k) <= 7 and any(c in "NM" for c in k):
                y_awal = b["y"] - 60
                break
    if y_awal is None:
        return None, None

    # Batas bawah: baris pertama di kolom kanan yang berisi tanggal (Tempat/Tgl Lahir)
    y_batas = y_awal + 200
    for b in baris:
        if b["y"] > y_awal + 40 and b["x_left"] >= batas_kolom and adalah_tanggal(b["teks"]):
            y_batas = b["y"] - 10
            break

    kandidat = []
    for b in baris:
        if b["x_left"] < batas_kolom:
            continue
        if b["y"] <= y_awal + 20 or b["y"] > y_batas:
            continue
        if banyak_digit(b["teks"]) > 2 or adalah_label_lain(b["teks"]) or header(b["teks"]):
            continue
        kandidat.append(b)

    if not kandidat:
        return None, None

    kandidat.sort(key=lambda b: (b["y"], b["x_left"]))
    terpilih = [kandidat[0]]
    # Baris kedua hanya dipakai kalau menempel rapat (nama panjang dua baris)
    if len(kandidat) > 1 and kandidat[1]["y"] - kandidat[0]["y"] <= 30:
        terpilih.append(kandidat[1])

    nama = bersih_nama(" ".join(b["teks"] for b in terpilih))
    if not nama or len(nama) < 3:
        return None, None

    skor = sum(b["skor"] for b in terpilih) / len(terpilih)
    return nama, skor


def bersih_nama(teks: str) -> str | None:
    """Sisakan huruf, spasi, titik, dan apostrof; rapikan spasi ganda."""
    hanya_huruf = re.sub(r"[^A-Za-z\s.'`\-]", " ", teks or "")
    hasil = re.sub(r"\s+", " ", hanya_huruf).strip().upper()
    if len(hasil) < 3:
        return None
    return hasil


def normalisasi_orientasi_90(crop: np.ndarray) -> tuple[np.ndarray, list[dict]]:
    """
    Betulkan putaran 90° pada crop KTP sebelum ekstraksi final.

    e-KTP itu LANDSCAPE (lebar > tinggi); crop PORTRAIT berarti kartu menyamping.
    Dicoba 2–3 kandidat orientasi (bukan derajat-per-derajat), OCR tiap kandidat,
    lalu dipilih yang menghasilkan NIK 16-digit valid; bila tak ada NIK, yang
    jumlah karakter teksnya terbanyak. Mengembalikan (crop_terpilih, baris_ocr)
    agar OCR tidak perlu diulang untuk orientasi itu.
    """
    h, w = crop.shape[:2]
    if h > w:
        # Portrait → prioritaskan dua rotasi 90°; sertakan asli sebagai cadangan.
        kandidat = [
            cv2.rotate(crop, cv2.ROTATE_90_CLOCKWISE),
            cv2.rotate(crop, cv2.ROTATE_90_COUNTERCLOCKWISE),
            crop,
        ]
    else:
        # Landscape → biasanya sudah benar; 180° menjaga kasus kartu terbalik.
        kandidat = [crop, cv2.rotate(crop, cv2.ROTATE_180)]

    terbaik_crop = crop
    terbaik_baris: list[dict] = []
    skor_terbaik = (-1, -1)  # (punya_NIK, jumlah_karakter)
    for c in kandidat:
        baris = jalankan_ocr(c)
        nik, _ = ekstrak_nik(baris)
        total_char = sum(len(b["teks"]) for b in baris)
        skor = (1 if nik else 0, total_char)
        if skor > skor_terbaik:
            skor_terbaik = skor
            terbaik_crop = c
            terbaik_baris = baris
        if nik:
            # NIK 16-digit valid = sinyal kuat orientasi benar → berhenti lebih awal
            # (kandidat diurut dari yang paling mungkin), hemat OCR.
            break

    return terbaik_crop, terbaik_baris


def _deteksi_box(img: np.ndarray) -> tuple[float, np.ndarray] | None:
    """Satu kali deteksi YOLO; kembalikan (conf_tertinggi, box_xyxy) atau None."""
    hasil = M.yolo.predict(img, conf=YOLO_CONF, iou=YOLO_IOU, imgsz=YOLO_IMGSZ, verbose=False)[0]
    if hasil.boxes is None or len(hasil.boxes) == 0:
        return None
    conf = hasil.boxes.conf.cpu().numpy()
    idx = int(np.argmax(conf))
    return float(conf[idx]), hasil.boxes.xyxy.cpu().numpy()[idx].astype(int)


def deteksi_orientasi_terbaik(img: np.ndarray) -> tuple[np.ndarray, float, np.ndarray] | None:
    """
    TTA orientasi untuk KTP vertikal/terbalik. Coba orientasi ASLI dulu; bila
    sudah seyakin YOLO_TTA_TRIGGER, pakai itu. Kalau 0 box / kurang yakin, ulangi
    deteksi pada rotasi 90°CW, 90°CCW, 180°, lalu pilih confidence TERTINGGI.

    Return (img_orientasi_terpilih, conf, box_xyxy) atau None bila semua gagal.
    """
    asli = _deteksi_box(img)
    if asli is not None and asli[0] >= YOLO_TTA_TRIGGER:
        return img, asli[0], asli[1]

    kandidat: list[tuple[float, np.ndarray, np.ndarray]] = []
    if asli is not None:
        kandidat.append((asli[0], img, asli[1]))

    rotasi = [
        cv2.rotate(img, cv2.ROTATE_90_CLOCKWISE),
        cv2.rotate(img, cv2.ROTATE_90_COUNTERCLOCKWISE),
        cv2.rotate(img, cv2.ROTATE_180),
    ]
    for im in rotasi:
        d = _deteksi_box(im)
        if d is not None:
            kandidat.append((d[0], im, d[1]))

    if not kandidat:
        return None
    kandidat.sort(key=lambda t: t[0], reverse=True)
    conf, im_terbaik, box = kandidat[0]
    return im_terbaik, conf, box


@app.post("/v1/ktp/scan", response_model=RespScanKtp, dependencies=[Depends(wajib_api_key)])
async def scan_ktp(image: UploadFile = File(...)) -> RespScanKtp:
    """YOLOv10n mendeteksi & meng-crop e-KTP, lalu PaddleOCR membaca Nama & NIK."""
    mulai = time.time()

    if M.yolo is None or (M.ocr is None and M.ocr_paddle is None):
        raise HTTPException(status_code=503, detail="Model deteksi/OCR belum siap")

    img = baca_gambar(await image.read())

    # ── Deteksi + TTA orientasi (menangani KTP vertikal/terbalik) ──
    terbaik = deteksi_orientasi_terbaik(img)
    if terbaik is None:
        return RespScanKtp(
            ok=False,
            alasan="e-KTP tidak terdeteksi pada gambar. Pastikan kartu terlihat penuh dan tidak terpotong.",
            latencyMs=ms_sejak(mulai),
        )
    # Pakai gambar pada orientasi yang terdeteksi paling yakin untuk crop+OCR.
    img, skor_deteksi, box = terbaik
    x1, y1, x2, y2 = box

    # ── Crop dengan margin ──
    tinggi, lebar = img.shape[:2]
    mx = int((x2 - x1) * CROP_MARGIN)
    my = int((y2 - y1) * CROP_MARGIN)
    x1 = max(0, x1 - mx)
    y1 = max(0, y1 - my)
    x2 = min(lebar, x2 + mx)
    y2 = min(tinggi, y2 + my)
    crop = img[y1:y2, x1:x2]

    if crop.size == 0:
        return RespScanKtp(
            ok=False, alasan="Area e-KTP hasil deteksi tidak valid.", latencyMs=ms_sejak(mulai)
        )

    crop, baris = normalisasi_orientasi_90(crop)   # OCR crop orientasi-terbaik, tanpa deskew/enhance
    nik, conf_nik = ekstrak_nik(baris)
    nama, conf_nama = ekstrak_nama(baris)

    # cropB64 = crop yang sudah tegak (natural, tanpa CLAHE/unsharp agresif).
    berhasil, buf = cv2.imencode(".jpg", crop, [int(cv2.IMWRITE_JPEG_QUALITY), 92])
    crop_b64 = base64.b64encode(buf.tobytes()).decode("ascii") if berhasil else None

    return RespScanKtp(
        ok=True,
        nama=nama,
        nik=nik,
        confNama=conf_nama,
        confNik=conf_nik,
        skorDeteksi=skor_deteksi,
        cropB64=crop_b64,
        latencyMs=ms_sejak(mulai),
    )


# ══════════════════════════ MODUL 3: WAJAH (ArcFace) ════════════════════════

def pilih_wajah(img: np.ndarray) -> tuple[Any | None, str | None, float]:
    """
    Deteksi wajah dan jalankan quality gate.

    Mengembalikan (wajah, alasan_penolakan, skor_kualitas). Alasan penolakan
    ditulis dalam bahasa yang bisa ditindaklanjuti tamu, bukan istilah teknis —
    "wajah terlalu kecil" lebih berguna daripada "bbox < 80 px".
    """
    if M.wajah is None:
        raise HTTPException(status_code=503, detail="Model wajah belum siap")

    daftar = M.wajah.get(img)

    if not daftar:
        return None, "Wajah tidak terdeteksi. Pastikan wajah menghadap kamera dan pencahayaan cukup.", 0.0

    if len(daftar) > 1:
        # Untuk enrollment, lebih dari satu wajah harus ditolak: salah pilih
        # berarti tamu terdaftar dengan wajah orang lain.
        return None, f"Terdeteksi {len(daftar)} wajah dalam foto. Mohon unggah foto berisi satu wajah saja.", 0.0

    wajah = daftar[0]
    x1, y1, x2, y2 = wajah.bbox.astype(int)
    lebar_wajah = max(0, x2 - x1)
    det_skor = float(getattr(wajah, "det_score", 1.0))

    if lebar_wajah < WAJAH_MIN_PIKSEL:
        return None, "Wajah terlihat terlalu kecil. Mohon ambil foto dari jarak lebih dekat.", 0.0
    if det_skor < WAJAH_MIN_DET_SKOR:
        return None, "Wajah tidak terdeteksi dengan jelas. Mohon ambil ulang foto.", 0.0

    potongan = img[max(0, y1):y2, max(0, x1):x2]
    tajam = ketajaman(potongan) if potongan.size else 0.0
    if tajam < WAJAH_MIN_KETAJAMAN:
        return None, "Foto terlalu buram. Mohon tahan kamera lebih stabil dan ambil ulang.", 0.0

    # Skor kualitas gabungan 0–1, dipakai sebagai kriteria DSS dan untuk
    # memantau mutu enrollment dari waktu ke waktu.
    kualitas = float(
        np.clip(
            0.5 * det_skor
            + 0.3 * min(1.0, lebar_wajah / 200.0)
            + 0.2 * min(1.0, tajam / 200.0),
            0.0,
            1.0,
        )
    )
    return wajah, None, kualitas


def embedding_dari(wajah: Any) -> np.ndarray:
    """
    Ambil embedding yang sudah L2-normalized, sehingga cosine similarity
    cukup dihitung dengan dot product.
    """
    vek = getattr(wajah, "normed_embedding", None)
    if vek is None:
        mentah = np.asarray(wajah.embedding, dtype=np.float32)
        norma = np.linalg.norm(mentah)
        vek = mentah / norma if norma > 0 else mentah
    return np.asarray(vek, dtype=np.float32)


def b64_ke_vektor(b64: str) -> np.ndarray:
    vek = np.frombuffer(base64.b64decode(b64), dtype=np.float32)
    if vek.size == 0:
        raise HTTPException(status_code=400, detail="Embedding kosong")
    norma = np.linalg.norm(vek)
    return vek / norma if norma > 0 else vek


@app.post("/v1/face/embed", response_model=RespEmbedWajah, dependencies=[Depends(wajib_api_key)])
async def embed_wajah(image: UploadFile = File(...)) -> RespEmbedWajah:
    """Face enrollment: hasilkan template biometrik dari satu foto selfie."""
    mulai = time.time()
    img = baca_gambar(await image.read())

    # Resize kalau gambar input lebih besar dari 1600 px di sisi terpanjang
    MAKS_INPUT = 1600
    if max(img.shape[:2]) > MAKS_INPUT:
        skala = MAKS_INPUT / max(img.shape[:2])
        h, w = img.shape[:2]
        img = cv2.resize(
            img,
            (int(w * skala), int(h * skala)),
            interpolation=cv2.INTER_AREA,
        )

    wajah, alasan, kualitas = pilih_wajah(img)
    if wajah is None:
        return RespEmbedWajah(ok=False, alasan=alasan, latencyMs=ms_sejak(mulai))

    vek = embedding_dari(wajah)
    return RespEmbedWajah(
        ok=True,
        embeddingB64=base64.b64encode(vek.astype(np.float32).tobytes()).decode("ascii"),
        dimensi=int(vek.size),
        kualitas=kualitas,
        latencyMs=ms_sejak(mulai),
    )


@app.post("/v1/face/verify", response_model=RespVerifikasiWajah, dependencies=[Depends(wajib_api_key)])
async def verifikasi_wajah(
    image: UploadFile = File(...),
    embedding_b64: str = Form(...),
) -> RespVerifikasiWajah:
    """
    Verifikasi 1:1 — jalur utama di gate.

    Quality gate di sini SENGAJA lebih longgar daripada saat enrollment:
    di gate, menolak tamu yang sah karena pencahayaan kurang ideal lebih
    merugikan daripada menerima foto yang agak kurang tajam, sebab keputusan
    masih dijaga oleh ambang kemiripan.
    """
    mulai = time.time()
    img = baca_gambar(await image.read())

    if M.wajah is None:
        raise HTTPException(status_code=503, detail="Model wajah belum siap")

    daftar = M.wajah.get(img)
    if not daftar:
        return RespVerifikasiWajah(
            ok=False, alasan="Wajah tidak terdeteksi. Mohon menghadap kamera.", latencyMs=ms_sejak(mulai)
        )

    # Di gate, ambil wajah terbesar: itulah orang yang berdiri paling depan.
    wajah = max(daftar, key=lambda f: (f.bbox[2] - f.bbox[0]) * (f.bbox[3] - f.bbox[1]))

    vek_hidup = embedding_dari(wajah)
    vek_terdaftar = b64_ke_vektor(embedding_b64)

    if vek_hidup.size != vek_terdaftar.size:
        return RespVerifikasiWajah(
            ok=False,
            alasan=(
                f"Dimensi embedding tidak sama ({vek_hidup.size} vs {vek_terdaftar.size}). "
                "Kemungkinan data lama dibuat dengan versi model berbeda."
            ),
            latencyMs=ms_sejak(mulai),
        )

    skor = float(np.dot(vek_hidup, vek_terdaftar))
    return RespVerifikasiWajah(
        ok=True,
        skor=skor,
        ambang=WAJAH_AMBANG_1TO1,
        cocok=skor >= WAJAH_AMBANG_1TO1,
        latencyMs=ms_sejak(mulai),
    )


@app.post("/v1/face/identify", response_model=RespIdentifikasiWajah, dependencies=[Depends(wajib_api_key)])
async def identifikasi_wajah(
    image: UploadFile = File(...),
    galeri: str = Form(...),
    abaikan_margin: bool = Form(False),
) -> RespIdentifikasiWajah:
    """
    Identifikasi 1:N dengan galeri terbatas.

    Perbandingan dilakukan brute-force dengan satu operasi matriks. Untuk
    galeri puluhan sampai ribuan wajah, ini di bawah 10 ms — FAISS atau
    index vektor lain tidak memberi manfaat nyata di skala ini, dan hanya
    menambah komponen yang harus dipertanggungjawabkan.
    """
    mulai = time.time()

    try:
        daftar_galeri = json.loads(galeri)
        if not isinstance(daftar_galeri, list) or not daftar_galeri:
            raise ValueError
    except (json.JSONDecodeError, ValueError):
        raise HTTPException(status_code=400, detail="Parameter galeri harus JSON array dan tidak boleh kosong")

    img = baca_gambar(await image.read())

    if M.wajah is None:
        raise HTTPException(status_code=503, detail="Model wajah belum siap")

    daftar_wajah = M.wajah.get(img)
    if not daftar_wajah:
        return RespIdentifikasiWajah(
            ok=False, alasan="Wajah tidak terdeteksi. Mohon menghadap kamera.", latencyMs=ms_sejak(mulai)
        )

    wajah = max(daftar_wajah, key=lambda f: (f.bbox[2] - f.bbox[0]) * (f.bbox[3] - f.bbox[1]))
    vek_hidup = embedding_dari(wajah)

    id_daftar: list[str] = []
    matriks: list[np.ndarray] = []
    for item in daftar_galeri:
        try:
            vek = b64_ke_vektor(item["embeddingB64"])
            if vek.size != vek_hidup.size:
                continue  # lewati entri dari versi model yang berbeda
            id_daftar.append(str(item["id"]))
            matriks.append(vek)
        except (KeyError, TypeError, HTTPException):
            continue

    if not matriks:
        return RespIdentifikasiWajah(
            ok=False,
            alasan="Tidak ada entri galeri yang dapat dibandingkan.",
            latencyMs=ms_sejak(mulai),
        )

    skor_semua = np.asarray(matriks, dtype=np.float32) @ vek_hidup
    urut = np.argsort(-skor_semua)
    skor_1 = float(skor_semua[urut[0]])
    skor_2 = float(skor_semua[urut[1]]) if len(urut) > 1 else -1.0
    margin = skor_1 - skor_2 if skor_2 > -1.0 else None

    # Secara default dua syarat harus dipenuhi bersama: melewati ambang DAN cukup
    # unggul dari kandidat kedua. Syarat kedua yang menahan kasus "dua orang mirip"
    # pada 1:N TERBUKA (galeri lintas-tiket).
    #
    # `abaikan_margin=True` dipakai untuk galeri TERTUTUP satu tiket rombongan:
    # semua kandidat adalah peserta sah dari tiket yang sama, jadi memilih peserta
    # dengan skor tertinggi yang melewati ambang sudah benar — margin antar sesama
    # peserta tidak boleh menolak verifikasi. Ambang (WAJAH_AMBANG_1TON) tetap.
    lolos_ambang = skor_1 >= WAJAH_AMBANG_1TON
    if abaikan_margin:
        cocok = lolos_ambang
    else:
        cocok = lolos_ambang and (margin is None or margin >= WAJAH_MARGIN_MIN)

    alasan = None
    if not abaikan_margin and lolos_ambang and margin is not None and margin < WAJAH_MARGIN_MIN:
        alasan = (
            f"Dua kandidat memiliki kemiripan yang terlalu berdekatan "
            f"(selisih {margin:.3f}). Gunakan QR tiket atau verifikasi manual."
        )

    return RespIdentifikasiWajah(
        ok=True,
        alasan=alasan,
        idTerpilih=id_daftar[int(urut[0])] if cocok else None,
        skor=skor_1,
        margin=margin,
        ambang=WAJAH_AMBANG_1TON,
        cocok=cocok,
        latencyMs=ms_sejak(mulai),
    )


# ═════════════════════════════ MODUL 4: TOPSIS ══════════════════════════════

def hitung_topsis(kandidat: list[KandidatDss]) -> list[BarisHasilDss]:
    """
    TOPSIS varian jangkar (batch-invariant).

    Tiap kriteria dinormalisasi dengan batas skala tetap dari konfigurasi
    penelitian, bukan dari kandidat lain. Solusi ideal = skala terbaik dan
    anti-ideal = skala terburuk, sehingga skor satu tiket tidak berubah oleh
    tiket lain di dashboard. Ci = D- / (D+ + D-).
    """
    nama = list(KRITERIA.keys())
    w = np.asarray([KRITERIA[k]["bobot"] for k in nama], dtype=np.float64)
    w = w / w.sum()
    lo = np.asarray([KRITERIA[k]["batas"][0] for k in nama], dtype=np.float64)
    hi = np.asarray([KRITERIA[k]["batas"][1] for k in nama], dtype=np.float64)
    benefit = np.asarray([KRITERIA[k]["arah"] == "benefit" for k in nama], dtype=bool)
    rentang = np.where(hi - lo == 0, 1.0, hi - lo)

    # Nilai yang tidak dikirim dianggap terburuk (sikap konservatif).
    terburuk = np.where(benefit, lo, hi)
    X = np.asarray(
        [[float(kd.kriteria.get(k, terburuk[j])) for j, k in enumerate(nama)] for kd in kandidat],
        dtype=np.float64,
    )
    X = np.clip(X, lo, hi)

    S = (X - lo) / rentang                 # 0..1 pada skala mentah
    S = np.where(benefit, S, 1.0 - S)      # 1 = terbaik, 0 = terburuk

    V = w * S
    D_plus = np.sqrt(((w - V) ** 2).sum(axis=1))
    D_minus = np.sqrt((V ** 2).sum(axis=1))
    pembagi = np.where(D_plus + D_minus == 0, 1e-12, D_plus + D_minus)
    C = D_minus / pembagi

    urutan = np.argsort(-C, kind="stable")
    peringkat = np.empty(len(kandidat), dtype=int)
    for posisi, idx in enumerate(urutan):
        peringkat[idx] = posisi + 1

    hasil: list[BarisHasilDss] = []
    for i, kd in enumerate(kandidat):
        skor = float(C[i])
        if skor >= DSS_AMBANG_DISARANKAN:
            rekomendasi = "DISARANKAN"
        elif skor >= DSS_AMBANG_PERTIMBANGKAN:
            rekomendasi = "PERTIMBANGKAN"
        else:
            rekomendasi = "TIDAK_DISARANKAN"
        detail = {
            nm: {
                "mentah": float(X[i, j]),
                "ternormalisasi": float(S[i, j]),
                "terbobot": float(V[i, j]),
            }
            for j, nm in enumerate(nama)
        }
        hasil.append(
            BarisHasilDss(
                id=kd.id,
                skor=skor,
                peringkat=int(peringkat[i]),
                rekomendasi=rekomendasi,
                detail=detail,
            )
        )
    return hasil


@app.post("/v1/dss/score", response_model=RespDss, dependencies=[Depends(wajib_api_key)])
async def skor_dss(req: ReqDss) -> RespDss:
    """Hitung rekomendasi TOPSIS. Keputusan akhir tetap pada karyawan."""
    mulai = time.time()

    tidak_dikenal = set()
    for kd in req.kandidat:
        tidak_dikenal |= set(kd.kriteria.keys()) - set(KRITERIA.keys())
    if tidak_dikenal:
        # Dibuat gagal keras, bukan diabaikan: kriteria yang salah nama akan
        # membuat bobot menempel pada kriteria lain tanpa gejala apa pun.
        raise HTTPException(
            status_code=400,
            detail=f"Kriteria tidak dikenal: {sorted(tidak_dikenal)}. Yang dikenal: {sorted(KRITERIA)}",
        )

    return RespDss(hasil=hitung_topsis(req.kandidat), latencyMs=ms_sejak(mulai))


# ════════════════════ MODUL 5: AI ASSISTANT (RAG + LLM) ═════════════════════
# Meniru notebook RAG: e5 (query:), cosine top-k + ambang, penulis JSON dengan
# kutipan mentah, verifikasi kutipan mode KETAT, pemeriksa kedua, dan label
# otoritas ditegakkan oleh kode. Konfigurasi prompt dibaca dari
# config/konfigurasi_rag.json; ambang & top-k dari .env (RAG_AMBANG_MIRIP=0.83).

RAG_KONFIG = Path(os.getenv("RAG_KONFIG", AKAR / "config" / "konfigurasi_rag.json"))
RAG_KECUALIKAN_BAGIAN = os.getenv("RAG_KECUALIKAN_BAGIAN", "0") == "1"
LLM_NUM_CTX = int(os.getenv("LLM_NUM_CTX", "6144"))
LLM_TIMEOUT = float(os.getenv("LLM_TIMEOUT", "240"))

_RAG: dict[str, Any] = {}
_RAG_AKTIF: np.ndarray | None = None


def muat_index_rag() -> None:
    """Muat konfigurasi, vektor, dan chunk. Index dibangun notebook, bukan di sini."""
    from sentence_transformers import SentenceTransformer

    global _RAG_AKTIF

    for p in (RAG_KONFIG, AKAR / "docs" / "konfigurasi_rag.json"):
        if p.exists():
            _RAG.clear()
            _RAG.update(json.loads(p.read_text(encoding="utf-8")))
            break
    else:
        raise FileNotFoundError(f"konfigurasi_rag.json tidak ditemukan ({RAG_KONFIG})")

    berkas_vektor = DIR_INDEX / "vektor.npy"
    berkas_chunk = DIR_INDEX / "chunk.json"
    if not berkas_vektor.exists() or not berkas_chunk.exists():
        raise FileNotFoundError(f"Index tidak ditemukan di {DIR_INDEX}")

    M.embedder = SentenceTransformer(MODEL_EMBEDDING)
    vek = np.load(berkas_vektor).astype(np.float32)
    norma = np.linalg.norm(vek, axis=1, keepdims=True)
    norma[norma == 0] = 1.0
    M.rag_vektor = vek / norma

    chunk = json.loads(berkas_chunk.read_text(encoding="utf-8"))
    M.rag_chunk = chunk if isinstance(chunk, list) else chunk.get("chunks", chunk)

    if len(M.rag_chunk) != M.rag_vektor.shape[0]:
        raise ValueError(
            f"Jumlah chunk ({len(M.rag_chunk)}) tidak sama dengan jumlah vektor "
            f"({M.rag_vektor.shape[0]}). Bangun ulang index."
        )
    _RAG_AKTIF = np.asarray(
        [not (RAG_KECUALIKAN_BAGIAN and str(c["kode"]).startswith("BAGIAN")) for c in M.rag_chunk],
        dtype=bool,
    )
    log.info(
        "Index RAG dimuat: %d chunk (%d aktif), ambang %.2f, top-k %d",
        len(M.rag_chunk), int(_RAG_AKTIF.sum()), RAG_AMBANG_MIRIP, RAG_TOP_K,
    )


def _anaforik(teks: str) -> bool:
    """Pendekatan: pertanyaan lanjutan yang merujuk hal sebelumnya (belum identik dgn notebook)."""
    kata = set(re.findall(r"[a-z]+", teks.lower()))
    return bool(kata & {"itu", "tersebut", "tadi", "mereka", "dia", "situ", "sana", "nya"})


def _varian_kueri(pertanyaan: str, riwayat: list[str] | None) -> list[str]:
    varian = [pertanyaan]
    if riwayat and (len(pertanyaan) < 30 or _anaforik(pertanyaan)):
        varian.append(f"{riwayat[-1]} {pertanyaan}")
    return varian


def cari(
    kueri: str | list[str],
    top_k: int | None = None,
    min_sim: float | None = None,
    pakai_ambang: bool = True,
) -> list[tuple[dict[str, Any], float]]:
    """Top-k chunk menurut skor terbaik antar varian kueri (sama dengan notebook)."""
    if M.embedder is None or M.rag_vektor is None or not M.rag_chunk or _RAG_AKTIF is None:
        return []
    top_k = RAG_TOP_K if top_k is None else top_k
    min_sim = RAG_AMBANG_MIRIP if min_sim is None else min_sim

    varian = [kueri] if isinstance(kueri, str) else list(kueri)
    v = M.embedder.encode(["query: " + x for x in varian], normalize_embeddings=True).astype(np.float32)
    skor = (v @ M.rag_vektor.T).max(axis=0)
    skor = np.where(_RAG_AKTIF, skor, -np.inf)

    k = min(top_k, int(_RAG_AKTIF.sum()))
    hasil: list[tuple[dict[str, Any], float]] = []
    for i in np.argsort(-skor, kind="stable")[:k]:
        s = float(skor[int(i)])
        if pakai_ambang and s < min_sim:
            continue
        hasil.append((M.rag_chunk[int(i)], s))
    return hasil


def _rapikan(teks: str) -> str:
    return " ".join(teks.split())


def _parse_json(teks: str) -> dict[str, Any]:
    teks = re.sub(r"^```(?:json)?\s*", "", teks.strip())
    teks = re.sub(r"\s*```$", "", teks)
    m = re.search(r"\{.*\}", teks, re.DOTALL)
    if m:
        teks = m.group(0)
    nilai = json.loads(teks)
    if not isinstance(nilai, dict):
        raise ValueError("Respons bukan objek JSON.")
    return nilai


def _perkiraan_token(*teks: str) -> int:
    return int(sum(len(t) for t in teks) / 2.8) + 50


async def panggil_llm(system: str, user: str, *, max_token: int | None = None, json_mode: bool = False) -> str:
    """LLM lokal lewat API native Ollama: temperature 0 dan num_ctx diatur eksplisit."""
    import httpx

    dasar = LLM_BASE_URL.rstrip("/")
    if dasar.endswith("/v1"):
        dasar = dasar[:-3]
    payload: dict[str, Any] = {
        "model": LLM_MODEL,
        "stream": False,
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
        "options": {
            "temperature": 0,
            "num_ctx": LLM_NUM_CTX,
            "num_predict": max_token or LLM_MAKS_TOKEN,
        },
    }
    if json_mode and os.getenv("LLM_JSON_MODE", "0") == "1":
        payload["format"] = "json"
    if os.getenv("LLM_THINK", "") == "off":
        payload["think"] = False
    async with httpx.AsyncClient(timeout=LLM_TIMEOUT) as klien:
        resp = await klien.post(f"{dasar}/api/chat", json=payload)
        resp.raise_for_status()
        teks = str(resp.json()["message"]["content"]).strip()
    if "</think>" in teks:
        teks = teks.split("</think>", 1)[1].strip()
    return teks


async def jawab_rag(pertanyaan: str, riwayat: list[str] | None = None) -> dict[str, Any]:
    """Alur identik dengan jawab() di notebook (mode verifikasi kutipan: ketat)."""
    import httpx

    pesan_tolak = _RAG["pesan_tolak"]
    hasil: dict[str, Any] = {
        "status": "", "teks": pesan_tolak, "sumber": [], "otoritas": [],
        "skorTeratas": 0.0, "chunk": [],
    }

    if not pertanyaan or not pertanyaan.strip():
        hasil.update(status="kosong", teks="Silakan tulis pertanyaan Anda.")
        return hasil
    maks_tanya = int(_RAG.get("max_panjang_tanya", 1000))
    if len(pertanyaan) > maks_tanya:
        hasil.update(status="terlalu_panjang",
                     teks=f"Pertanyaan terlalu panjang. Mohon ringkas hingga {maks_tanya} karakter.")
        return hasil

    ditemukan = cari(_varian_kueri(pertanyaan, riwayat))
    if ditemukan:
        hasil["skorTeratas"] = ditemukan[0][1]
    if not ditemukan:
        hasil["status"] = "ditolak_retrieval"
        return hasil
    skor_kode = {c["kode"]: round(s, 4) for c, s in ditemukan}

    sumber = [
        {"id": n, "kode": c["kode"], "judul": c["judul"], "otoritas": c["otoritas"],
         "sumber_dok": c.get("sumber_dok", ""), "text": c["text"]}
        for n, (c, _s) in enumerate(ditemukan, start=1)
    ]

    system_rag = _RAG["system_rag"]
    maks_masuk = int(_RAG.get("max_input_tokens", 3600))
    dipilih: list[dict[str, Any]] = []
    muatan = ""
    for s in sumber:
        calon = dipilih + [s]
        m = json.dumps({"pertanyaan": pertanyaan, "sumber": calon}, ensure_ascii=False)
        if _perkiraan_token(system_rag, m) <= maks_masuk:
            dipilih, muatan = calon, m
    if not dipilih:
        hasil["status"] = "konteks_tidak_muat"
        return hasil

    try:
        mentah = await panggil_llm(system_rag, muatan, json_mode=True)
    except httpx.HTTPError as e:
        log.exception("Pemanggilan LLM gagal: %s", e)
        raise HTTPException(status_code=503, detail="Layanan LLM tidak tersedia") from e
    if os.getenv("RAG_DEBUG") == "1":
        log.info("RAG mentah penulis: %s", mentah[:1200])
    try:
        balasan = _parse_json(mentah)
    except Exception as e:  # noqa: BLE001
        hasil["status"] = f"galat_parsing:{type(e).__name__}"
        return hasil

    if balasan.get("cukup") is not True:
        hasil["status"] = "ditolak_model"
        return hasil
    jwb, bukti = balasan.get("jawaban"), balasan.get("bukti")
    if not isinstance(jwb, str) or not jwb.strip() or not isinstance(bukti, list) or not bukti:
        hasil["status"] = "ditolak_bentuk"
        return hasil

    peta = {s["id"]: s for s in dipilih}
    terverifikasi: list[dict[str, Any]] = []
    for item in bukti:
        sid = item.get("id") if isinstance(item, dict) else None
        kutipan = item.get("kutipan") if isinstance(item, dict) else None
        if (type(sid) is not int or sid not in peta or not isinstance(kutipan, str)
                or len(_rapikan(kutipan)) < 15
                or _rapikan(kutipan) not in _rapikan(peta[sid]["text"])):
            if os.getenv("RAG_DEBUG") == "1":
                log.info("RAG kutipan ditolak: id=%r kutipan=%r", sid, kutipan)
            hasil["status"] = "ditolak_kutipan"
            return hasil
        terverifikasi.append({
            "kode": peta[sid]["kode"], "judul": peta[sid]["judul"],
            "otoritas": peta[sid]["otoritas"], "sumber_dok": peta[sid]["sumber_dok"],
            "kutipan": kutipan,
        })

    # Pemeriksa kedua KONDISIONAL (sesuai konfigurasi_rag.json): hanya jalan bila
    # jawaban memakai sumber lapangan/sintesis, atau skor retrieval tipis. Sumber
    # resmi/faq dengan margin jelas dilewati agar jawaban valid tidak tertolak.
    otoritas = sorted({t["otoritas"] for t in terverifikasi})
    kondisional = bool(_RAG.get("pemeriksa_kondisional", False))
    perlu_otoritas = set(_RAG.get("pemeriksa_otoritas", []))
    marjin = float(_RAG.get("pemeriksa_marjin_skor", 0.0))
    perlu_periksa = (
        not kondisional
        or bool(set(otoritas) & perlu_otoritas)
        or (hasil["skorTeratas"] - RAG_AMBANG_MIRIP) < marjin
    )
    if perlu_periksa:
        muatan_periksa = json.dumps(
            {"cakupan": _RAG["cakupan"], "pertanyaan": pertanyaan, "jawaban": jwb, "bukti": terverifikasi},
            ensure_ascii=False,
        )
        try:
            putusan = await panggil_llm(_RAG["system_pemeriksa"], muatan_periksa, max_token=8)
        except Exception:  # noqa: BLE001
            putusan = "TOLAK"
        if putusan.strip().upper().split()[:1] != ["LULUS"]:
            hasil["status"] = "ditolak_pemeriksa"
            return hasil

    teks_akhir = jwb.strip()
    if any(o in set(_RAG.get("otoritas_perlu_catatan", [])) for o in otoritas):
        teks_akhir += "\n\n" + _RAG["catatan_lapangan"]

    rujukan: list[str] = []
    for t in terverifikasi:
        label = f"{t['kode']} — {t['judul']}"
        if t["sumber_dok"]:
            label += f" ({t['sumber_dok']})"
        if label not in rujukan:
            rujukan.append(label)
    teks_akhir += "\n\nSumber:\n" + "\n".join(f"- {r}" for r in rujukan)

    kode_dipakai = list(dict.fromkeys(t["kode"] for t in terverifikasi))
    hasil.update(
        teks=teks_akhir, status="dijawab", otoritas=otoritas, sumber=kode_dipakai,
        chunk=[
            {"kode": c["kode"], "judul": c["judul"], "topik": c.get("topik", ""), "skor": skor_kode[c["kode"]]}
            for c, _s in ditemukan if c["kode"] in kode_dipakai
        ],
    )
    return hasil


class ChunkDipakai2(BaseModel):
    kode: str
    judul: str
    topik: str = ""
    skor: float


class RespAsisten2(BaseModel):
    ok: bool = True
    jawaban: str
    chunkDipakai: list[ChunkDipakai2] = []
    ditolak: bool = False
    status: str = ""
    otoritas: list[str] = []
    latencyMs: int = 0


class ReqRetrieve(BaseModel):
    pertanyaan: str
    tanpaAmbang: bool = True


@app.post("/v1/assistant/chat", response_model=RespAsisten2, dependencies=[Depends(wajib_api_key)])
async def chat_asisten(req: ReqAsisten) -> RespAsisten2:
    """RAG + penulis JSON + verifikasi kutipan + pemeriksa (sesuai notebook)."""
    mulai = time.time()
    if not _RAG or M.embedder is None:
        raise HTTPException(status_code=503, detail="Index RAG belum dimuat")
    riwayat = [p.isi for p in req.riwayat if p.dariTamu]
    h = await jawab_rag(req.pertanyaan, riwayat)
    return RespAsisten2(
        ok=True,
        jawaban=h["teks"],
        chunkDipakai=[ChunkDipakai2(**c) for c in h["chunk"]],
        ditolak=h["status"].startswith(("ditolak", "galat", "konteks")),
        status=h["status"],
        otoritas=h["otoritas"],
        latencyMs=ms_sejak(mulai),
    )


@app.post("/v1/assistant/retrieve", dependencies=[Depends(wajib_api_key)])
async def retrieve_asisten(req: ReqRetrieve) -> dict[str, Any]:
    """Retrieval saja (tanpa LLM) - dipakai uji paritas terhadap notebook."""
    if M.embedder is None:
        raise HTTPException(status_code=503, detail="Index RAG belum dimuat")
    r = cari(_varian_kueri(req.pertanyaan, None), pakai_ambang=not req.tanpaAmbang)
    return {"ok": True, "ambang": RAG_AMBANG_MIRIP,
            "top3": [{"kode": c["kode"], "skor": round(s, 4)} for c, s in r]}


# ════════════════════════════════ KESEHATAN ═════════════════════════════════

@app.get("/healthz")
async def healthz() -> dict[str, Any]:
    """
    Dipakai oleh Docker healthcheck dan halaman status admin.
    Tidak dilindungi API key supaya pemeriksaan kesehatan tetap sederhana —
    isinya tidak memuat data apa pun.
    """
    return {
        "ok": all([M.yolo is not None, (M.ocr is not None or M.ocr_paddle is not None), M.wajah is not None]),
        "model": {
            "deteksi_ktp": YOLO_VERSI if M.yolo is not None else "BELUM DIMUAT",
            "ocr": (
                f"PaddleOCR ({OCR_VERSI})" if M.ocr_engine == "paddle" and M.ocr_paddle is not None
                else "EasyOCR (id,en)" if M.ocr is not None
                else "BELUM DIMUAT"
            ),
            "wajah": WAJAH_PAKET if M.wajah is not None else "BELUM DIMUAT",
            "dss": f"TOPSIS ({BOBOT_VERSI})",
            "rag": f"{len(M.rag_chunk)} chunk" if M.rag_chunk else "INDEX BELUM DIBANGUN",
            "llm": LLM_MODEL,
        },
        "ambang": {
            "yolo_conf": YOLO_CONF,
            "ocr_conf_min": OCR_CONF_MIN,
            "wajah_1to1": WAJAH_AMBANG_1TO1,
            "wajah_1ton": WAJAH_AMBANG_1TON,
            "wajah_margin_min": WAJAH_MARGIN_MIN,
        },
        "uptimeDetik": int(time.time() - M.waktu_mulai),
    }


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "main:app",
        host=os.getenv("HOST", "127.0.0.1"),
        port=int(os.getenv("PORT", "8001")),
        workers=1,  # lihat catatan di docstring atas berkas ini
    )
