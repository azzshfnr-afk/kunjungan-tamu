import json, shutil, time
import numpy as np
from pathlib import Path
from sentence_transformers import SentenceTransformer

AKAR = Path(".").resolve()
MASTER = AKAR / "knowledge_base" / "chunks_kb.json"
VEK = AKAR / "index" / "vektor.npy"
CHUNK = AKAR / "index" / "chunk.json"

F31 = {
    "kode": "F31",
    "judul": "F31. Apa yang harus dilakukan setelah mengirim registrasi?",
    "bagian": "BAGIAN F. TANYA JAWAB (FAQ)",
    "label_otoritas": "Tanya jawab",
    "otoritas": "faq",
    "topik": "setelah registrasi, setelah daftar, setelah mengirim formulir, langkah berikutnya, menunggu persetujuan, konfirmasi keputusan, cek email, pemberitahuan, check-in, konfirmasi kedatangan, gerbang utama, hari kunjungan, ditolak, disetujui",
    "sumber_dok": "",
    "file": "KB_AI_Assistant_EVisitor_Pupuk_Kujang.md",
    "bagian_ke": 1, "bagian_total": 1,
    "text": "Setelah mengisi formulir registrasi, tamu diharapkan memeriksa email secara berkala untuk mendapatkan konfirmasi keputusan kunjungan. Jika kunjungan diterima, tamu wajib melakukan konfirmasi kedatangan (check-in) kepada petugas keamanan di gerbang utama pada hari kunjungan. Jika kunjungan ditolak, tamu dapat mempertimbangkan langkah selanjutnya.",
}

MASTER.parent.mkdir(exist_ok=True)
if not MASTER.exists():
    shutil.copy(CHUNK, MASTER)
master = json.load(open(MASTER, encoding="utf-8"))
master = master if isinstance(master, list) else master.get("chunks", master)
if not any(c.get("kode") == "F31" for c in master):
    master.append(F31)
    json.dump(master, open(MASTER, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("F31 ditambahkan ke master")
else:
    print("F31 sudah ada di master")

lama = json.load(open(CHUNK, encoding="utf-8"))
lama_vek = np.load(VEK).astype("float32")
kode_ada = {c["kode"] for c in lama}
baru = [c for c in master if c["kode"] not in kode_ada]
print("chunk baru:", len(baru))
if baru:
    def t(c):
        k = f"{c['kode']} — {c['judul']}"
        if c.get("topik"): k += f"\nTopik: {c['topik']}"
        return f"{k}\n{c['text']}"
    m = SentenceTransformer("intfloat/multilingual-e5-base")
    vb = m.encode(["passage: " + t(c) for c in baru], normalize_embeddings=True).astype("float32")
    stamp = time.strftime("%Y%m%d-%H%M%S")
    shutil.copy(VEK, f"{VEK}.bak-{stamp}"); shutil.copy(CHUNK, f"{CHUNK}.bak-{stamp}")
    np.save(VEK, np.vstack([lama_vek, vb]))
    json.dump(lama + baru, open(CHUNK, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("TOTAL CHUNK SEKARANG:", len(lama) + len(baru))
