"""
Pembangun index RAG dari Knowledge Base perusahaan.

Dijalankan sebagai skrip terpisah, BUKAN saat service startup:

    python build_index.py

Alasannya praktis. Meng-embed seluruh Knowledge Base butuh waktu, dan kalau
dilakukan di startup maka setiap restart service — termasuk restart otomatis
setelah crash — akan membuat gate dan chatbot menunggu. Dengan dipisah,
index cukup dibangun ulang saat dokumen berubah.

Masukan : knowledge_base/*.json  (atau *.md dengan front-matter sederhana)
Keluaran: index/vektor.npy + index/chunk.json

Bentuk berkas JSON Knowledge Base:

[
  {
    "judul": "Prosedur Registrasi Kunjungan",
    "topik": "registrasi",
    "visibilitas": ["TAMU", "KARYAWAN", "PETUGAS"],
    "isi": "Tamu mengisi formulir registrasi daring paling lambat ..."
  }
]

Catatan tentang `visibilitas`: inilah penegak aturan privasi di lapisan
retrieval. Chunk yang memuat informasi internal karyawan — departemen, gedung
tempat bertugas, jadwal — HARUS diberi visibilitas ["KARYAWAN", "PETUGAS"]
saja, tanpa "TAMU". Mengandalkan instruksi di prompt saja tidak cukup kuat.
"""

from __future__ import annotations

import json
import os
import re
from pathlib import Path

import numpy as np
from sentence_transformers import SentenceTransformer

AKAR = Path(__file__).resolve().parent
DIR_KB = Path(os.getenv("DIR_KB", AKAR / "knowledge_base"))
DIR_INDEX = Path(os.getenv("DIR_INDEX", AKAR / "index"))
MODEL_EMBEDDING = os.getenv("MODEL_EMBEDDING", "paraphrase-multilingual-MiniLM-L12-v2")

# Panjang chunk dalam karakter. Terlalu panjang: konteks jadi berisik dan
# jawaban melebar. Terlalu pendek: satu prosedur terpotong di tengah dan
# jawabannya jadi separuh. 700 karakter dengan tumpang-tindih 120 adalah titik
# tengah yang bekerja baik untuk dokumen prosedur berbahasa Indonesia.
PANJANG_CHUNK = int(os.getenv("PANJANG_CHUNK", "700"))
TUMPANG_TINDIH = int(os.getenv("TUMPANG_TINDIH", "120"))

VISIBILITAS_DEFAULT = ["TAMU", "KARYAWAN", "PETUGAS"]


def pecah_teks(teks: str) -> list[str]:
    """
    Pecah per paragraf dulu, baru gabungkan sampai mendekati PANJANG_CHUNK.
    Memecah per paragraf lebih baik daripada memotong setiap N karakter,
    karena satu langkah prosedur tidak terbelah di tengah kalimat.
    """
    teks = re.sub(r"\n{3,}", "\n\n", teks.strip())
    paragraf = [p.strip() for p in teks.split("\n\n") if p.strip()]

    potongan: list[str] = []
    sekarang = ""

    for p in paragraf:
        if len(sekarang) + len(p) + 2 <= PANJANG_CHUNK:
            sekarang = f"{sekarang}\n\n{p}" if sekarang else p
            continue

        if sekarang:
            potongan.append(sekarang)
            # Bawa sedikit ekor chunk sebelumnya agar kalimat yang merujuk
            # paragraf sebelumnya tetap punya konteks.
            sekarang = (sekarang[-TUMPANG_TINDIH:] + "\n\n" + p) if TUMPANG_TINDIH else p
        else:
            sekarang = p

        # Paragraf tunggal yang sangat panjang tetap harus dipotong keras.
        while len(sekarang) > PANJANG_CHUNK:
            potongan.append(sekarang[:PANJANG_CHUNK])
            sekarang = sekarang[PANJANG_CHUNK - TUMPANG_TINDIH :]

    if sekarang.strip():
        potongan.append(sekarang.strip())

    return potongan


def muat_dokumen() -> list[dict]:
    """Baca seluruh dokumen Knowledge Base dari berkas JSON dan Markdown."""
    if not DIR_KB.exists():
        raise SystemExit(
            f"Direktori Knowledge Base tidak ditemukan: {DIR_KB}\n"
            "Buat direktori tersebut dan isi dengan berkas .json atau .md."
        )

    dokumen: list[dict] = []

    for berkas in sorted(DIR_KB.glob("*.json")):
        isi = json.loads(berkas.read_text(encoding="utf-8"))
        if isinstance(isi, dict):
            isi = [isi]
        for d in isi:
            dokumen.append(
                {
                    "judul": d.get("judul", berkas.stem),
                    "topik": d.get("topik", "umum"),
                    "visibilitas": d.get("visibilitas", VISIBILITAS_DEFAULT),
                    "isi": d.get("isi", ""),
                    "sumber": berkas.name,
                }
            )

    for berkas in sorted(DIR_KB.glob("*.md")):
        teks = berkas.read_text(encoding="utf-8")
        # Judul diambil dari heading pertama bila ada.
        cocok = re.match(r"^#\s+(.+)$", teks.strip().splitlines()[0] if teks.strip() else "")
        dokumen.append(
            {
                "judul": cocok.group(1).strip() if cocok else berkas.stem,
                "topik": berkas.stem,
                "visibilitas": VISIBILITAS_DEFAULT,
                "isi": teks,
                "sumber": berkas.name,
            }
        )

    if not dokumen:
        raise SystemExit(f"Tidak ada berkas .json atau .md di {DIR_KB}")

    return dokumen


def main() -> None:
    dokumen = muat_dokumen()
    print(f"Memuat {len(dokumen)} dokumen dari {DIR_KB}")

    chunk: list[dict] = []
    for d in dokumen:
        for i, potongan in enumerate(pecah_teks(d["isi"])):
            chunk.append(
                {
                    "judul": d["judul"],
                    "topik": d["topik"],
                    "visibilitas": d["visibilitas"],
                    "isi": potongan,
                    "sumber": d["sumber"],
                    "bagian": i + 1,
                }
            )

    print(f"Menghasilkan {len(chunk)} chunk. Memuat model embedding: {MODEL_EMBEDDING}")
    model = SentenceTransformer(MODEL_EMBEDDING)

    # Judul dan topik diikutkan dalam teks yang di-embed: pertanyaan tamu
    # sering memakai kata dari judul prosedur ("cara daftar kunjungan"),
    # sementara isi paragrafnya memakai kalimat formal.
    teks_embed = [f"{c['judul']} — {c['topik']}\n{c['isi']}" for c in chunk]

    vektor = model.encode(
        teks_embed,
        normalize_embeddings=True,  # supaya cosine = dot product
        batch_size=16,
        show_progress_bar=True,
    ).astype(np.float32)

    DIR_INDEX.mkdir(parents=True, exist_ok=True)
    np.save(DIR_INDEX / "vektor.npy", vektor)
    (DIR_INDEX / "chunk.json").write_text(
        json.dumps(chunk, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    # Ringkasan untuk dicantumkan di Bab III/IV.
    meta = {
        "model_embedding": MODEL_EMBEDDING,
        "dimensi": int(vektor.shape[1]),
        "jumlah_dokumen": len(dokumen),
        "jumlah_chunk": len(chunk),
        "panjang_chunk": PANJANG_CHUNK,
        "tumpang_tindih": TUMPANG_TINDIH,
        "chunk_khusus_internal": sum(1 for c in chunk if "TAMU" not in c["visibilitas"]),
    }
    (DIR_INDEX / "meta.json").write_text(
        json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    print(f"\nIndex tersimpan di {DIR_INDEX}")
    for k, v in meta.items():
        print(f"  {k}: {v}")
    print("\nJalankan ulang skrip ini setiap kali dokumen Knowledge Base berubah.")


if __name__ == "__main__":
    main()
