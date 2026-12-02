import sys
from pathlib import Path

p = Path("main.py")
t = p.read_text(encoding="utf-8")

lama = '''    muatan_periksa = json.dumps(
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

    otoritas = sorted({t["otoritas"] for t in terverifikasi})
    teks_akhir = jwb.strip()'''

baru = '''    # Pemeriksa kedua KONDISIONAL (sesuai konfigurasi_rag.json): hanya jalan bila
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

    teks_akhir = jwb.strip()'''

n = t.count(lama)
if n != 1:
    sys.exit(f"ABORT: jangkar ditemukan {n}x (harus 1x)")
p.write_text(t.replace(lama, baru), encoding="utf-8")
print("OK: pemeriksa dibuat kondisional")
