import sys
from pathlib import Path

p = Path(sys.argv[1] if len(sys.argv) > 1 else "page.tsx")
t = p.read_text(encoding="utf-8")

def ganti(lama, baru, label):
    n = t.count(lama)
    if n != 1:
        sys.exit(f"ABORT [{label}]: jangkar ditemukan {n}x (harus 1x)")
    return t.replace(lama, baru)

# 1) State AI setelah dataForm useState
a1 = '''        anggotaRombongan: [{ nama: "", email: "", noTelp: "", nik: "", ktp: null as File | null, selfie: null as File | null, ktpPreview: null as string | null, selfiePreview: null as string | null }],
    });
'''
b1 = a1 + '''
    // ── Hasil modul AI (scanId & faceId = rujukan data di server) ──
    const [ktpScanId, setKtpScanId] = useState<string | null>(null);
    const [faceId, setFaceId] = useState<string | null>(null);
    const [sedangScanKtp, setSedangScanKtp] = useState(false);
    const [sedangCekWajah, setSedangCekWajah] = useState(false);
    const [statusKtp, setStatusKtp] = useState<{ tone: "success" | "pending" | "error"; teks: string } | null>(null);
    const [statusWajah, setStatusWajah] = useState<{ tone: "success" | "pending" | "error"; teks: string } | null>(null);
'''
t = ganti(a1, b1, "state")

# 2) handleUploadKtp
a2 = '''    const handleUploadKtp = (file: any) => {
        if (file) {
            setFotoTamu(URL.createObjectURL(file));
            setDataForm({ ...dataForm, ktp: file });
            // TODO: kirim file ke API deteksi objek + OCR, lalu isi otomatis namaTamu & nik
            // dari hasil OCR dan tandai badge "KTP Terdeteksi" berdasarkan respons nyata.
        }
    };'''
b2 = '''    const handleUploadKtp = async (file: File) => {
        if (!file) return;
        setFotoTamu(URL.createObjectURL(file));
        setDataForm((d) => ({ ...d, ktp: file }));
        setKtpScanId(null);
        setSedangScanKtp(true);
        setStatusKtp({ tone: "pending", teks: "Membaca KTP…" });
        try {
            const fd = new FormData();
            fd.append("ktp", file);
            const res = await fetch("/api/ai/ktp-scan", { method: "POST", body: fd });
            const hasil = await res.json();
            if (!hasil.ok) {
                // Pembacaan gagal tidak menghentikan registrasi — tamu isi manual.
                setStatusKtp({ tone: "error", teks: hasil.message ?? "KTP tidak terbaca, isi manual" });
                return;
            }
            setKtpScanId(hasil.scanId);
            // Isi otomatis; nilai yang sudah diketik tamu tidak ditimpa.
            setDataForm((d) => ({
                ...d,
                namaTamu: d.namaTamu || (hasil.nama ?? ""),
                nik: d.nik || (hasil.nik ?? ""),
            }));
            setStatusKtp(
                hasil.perluPeriksaManual
                    ? { tone: "pending", teks: hasil.catatan ?? "KTP terbaca — mohon periksa Nama & NIK" }
                    : { tone: "success", teks: "KTP terdeteksi & data terbaca" }
            );
        } catch {
            setStatusKtp({ tone: "error", teks: "Gagal menghubungi server, isi manual" });
        } finally {
            setSedangScanKtp(false);
        }
    };'''
t = ganti(a2, b2, "handleUploadKtp")

# 3) handleUploadSelfie
a3 = '''    const handleUploadSelfie = (file: any) => {
        if (file) {
            setFotoSelfie(URL.createObjectURL(file));
            setDataForm({ ...dataForm, selfie: file });
            // TODO: kirim ke API face enrollment untuk membuat embedding wajah.
        }
    };'''
b3 = '''    const handleUploadSelfie = async (file: File) => {
        if (!file) return;
        setFotoSelfie(URL.createObjectURL(file));
        setDataForm((d) => ({ ...d, selfie: file }));
        // Hapus embedding sebelumnya supaya tidak menumpuk di server.
        if (faceId) {
            fetch(`/api/ai/face-check?id=${faceId}`, { method: "DELETE" }).catch(() => {});
        }
        setFaceId(null);
        setSedangCekWajah(true);
        setStatusWajah({ tone: "pending", teks: "Memproses wajah…" });
        try {
            const fd = new FormData();
            fd.append("selfie", file);
            const res = await fetch("/api/ai/face-check", { method: "POST", body: fd });
            const hasil = await res.json();
            if (!hasil.ok) {
                setStatusWajah({ tone: "error", teks: hasil.message ?? "Wajah tidak terbaca, ambil ulang" });
                return;
            }
            setFaceId(hasil.faceId);
            setStatusWajah({ tone: "success", teks: "Wajah terdeteksi & siap enrollment" });
        } catch {
            setStatusWajah({ tone: "error", teks: "Gagal menghubungi server, coba lagi" });
        } finally {
            setSedangCekWajah(false);
        }
    };'''
t = ganti(a3, b3, "handleUploadSelfie")

# 4) handleSubmit: kirim scanId & faceId
a4 = '''            formDataBaru.append("jamCheckOut", dataForm.jamCheckOut);
'''
b4 = a4 + '''            if (ktpScanId) formDataBaru.append("ktpScanId", ktpScanId);
            if (faceId) formDataBaru.append("faceId", faceId);
'''
t = ganti(a4, b4, "submit-ids")

# 5) resetForm
a5 = '''        setFotoSelfie(null); setSetujuData(false); setToastTampil(true);
'''
b5 = a5 + '''        setKtpScanId(null); setFaceId(null);
        setStatusKtp(null); setStatusWajah(null);
        setSedangScanKtp(false); setSedangCekWajah(false);
'''
t = ganti(a5, b5, "resetForm")

# 6) Badge KTP dinamis
a6 = '''                                            <div className="flex flex-wrap gap-1.5">
                                                {/* TODO: tampilkan badge ini berdasarkan respons API deteksi objek/OCR */}
                                                <VerifBadge tone="success">KTP Terdeteksi</VerifBadge>
                                            </div>'''
b6 = '''                                            <div className="flex flex-wrap gap-1.5">
                                                {sedangScanKtp ? (
                                                    <VerifBadge tone="pending">Membaca KTP…</VerifBadge>
                                                ) : statusKtp ? (
                                                    <VerifBadge tone={statusKtp.tone}>{statusKtp.teks}</VerifBadge>
                                                ) : (
                                                    <VerifBadge tone="pending">Menunggu pembacaan…</VerifBadge>
                                                )}
                                            </div>'''
t = ganti(a6, b6, "badge-ktp")

# 7) Badge selfie dinamis
a7 = '''                                        <div className="flex flex-wrap gap-1.5">
                                            <VerifBadge tone="success">Wajah Terdeteksi</VerifBadge>
                                        </div>'''
b7 = '''                                        <div className="flex flex-wrap gap-1.5">
                                            {sedangCekWajah ? (
                                                <VerifBadge tone="pending">Memproses wajah…</VerifBadge>
                                            ) : statusWajah ? (
                                                <VerifBadge tone={statusWajah.tone}>{statusWajah.teks}</VerifBadge>
                                            ) : (
                                                <VerifBadge tone="pending">Menunggu proses…</VerifBadge>
                                            )}
                                        </div>'''
t = ganti(a7, b7, "badge-selfie")

p.write_text(t, encoding="utf-8")
print("OK: 7 suntingan diterapkan")
