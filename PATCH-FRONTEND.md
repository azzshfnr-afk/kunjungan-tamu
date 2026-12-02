# Patch untuk `app/registrasi/page.tsx`

Frontend Anda sudah siap pakai, jadi perubahannya sengaja dibuat sekecil
mungkin: enam suntingan, semuanya di dalam `HalamanRegistrasi`. Tidak ada
komponen yang dibongkar.

Satu di antaranya adalah **perbaikan bug**, bukan penambahan fitur — lihat
suntingan 5.

---

## Suntingan 1 — Tambah state untuk hasil AI

Setelah blok `useState` yang ada (sekitar baris 341–358), tambahkan:

```tsx
// ── Hasil modul AI ──────────────────────────────────────────────────────────
// scanId & faceId adalah rujukan ke data yang disimpan di server.
// Embedding wajah TIDAK pernah dipegang browser — hanya UUID-nya.
const [ktpScanId, setKtpScanId] = useState<string | null>(null);
const [faceId, setFaceId] = useState<string | null>(null);
const [tiketToken, setTiketToken] = useState("");

const [statusKtp, setStatusKtp] = useState<{
    tone: "success" | "pending" | "error";
    teks: string;
} | null>(null);
const [statusWajah, setStatusWajah] = useState<{
    tone: "success" | "pending" | "error";
    teks: string;
} | null>(null);

const [sedangScanKtp, setSedangScanKtp] = useState(false);
const [sedangCekWajah, setSedangCekWajah] = useState(false);
```

Tambahkan juga ke `resetForm` (sekitar baris 556) supaya registrasi berikutnya
tidak memakai hasil AI dari registrasi sebelumnya:

```tsx
setKtpScanId(null); setFaceId(null); setTiketToken("");
setStatusKtp(null); setStatusWajah(null);
```

---

## Suntingan 2 — Sambungkan upload KTP ke YOLO + PaddleOCR

Ganti `handleUploadKtp` (baris 360–367, yang berisi TODO) dengan:

```tsx
const handleUploadKtp = async (file: File) => {
    if (!file) return;

    setFotoTamu(URL.createObjectURL(file));
    setDataForm((d) => ({ ...d, ktp: file }));
    setKtpScanId(null);
    setSedangScanKtp(true);
    setStatusKtp({ tone: "pending", teks: "Membaca KTP..." });

    try {
        const fd = new FormData();
        fd.append("ktp", await perkecilGambar(file, 1280));

        const res = await fetch("/api/ai/ktp-scan", { method: "POST", body: fd });
        const hasil = await res.json();

        if (!hasil.ok) {
            // Pembacaan gagal bukan alasan menghentikan registrasi —
            // tamu tetap bisa mengisi Nama dan NIK secara manual.
            setStatusKtp({
                tone: "error",
                teks: hasil.message ?? "KTP tidak terbaca, isi manual",
            });
            return;
        }

        setKtpScanId(hasil.scanId);

        // Auto-fill. Nilai yang sudah diisi tamu tidak ditimpa.
        setDataForm((d) => ({
            ...d,
            namaTamu: d.namaTamu || (hasil.nama ?? ""),
            nik: d.nik || (hasil.nik ?? ""),
        }));

        setStatusKtp(
            hasil.perluPeriksaManual
                ? {
                      tone: "pending",
                      teks: hasil.catatan ?? "KTP terdeteksi — mohon periksa hasil pembacaan",
                  }
                : { tone: "success", teks: "KTP terdeteksi & data terbaca" }
        );
    } catch {
        setStatusKtp({ tone: "error", teks: "Gagal menghubungi server, isi manual" });
    } finally {
        setSedangScanKtp(false);
    }
};
```

---

## Suntingan 3 — Sambungkan upload selfie ke InsightFace

Ganti `handleUploadSelfie` (baris 368–374) dengan:

```tsx
const handleUploadSelfie = async (file: File) => {
    if (!file) return;

    setFotoSelfie(URL.createObjectURL(file));
    setDataForm((d) => ({ ...d, selfie: file }));

    // Hapus embedding sebelumnya supaya tidak menumpuk di server.
    if (faceId) {
        fetch(`/api/ai/face-check?id=${faceId}`, { method: "DELETE" }).catch(() => {});
    }
    setFaceId(null);
    setSedangCekWajah(true);
    setStatusWajah({ tone: "pending", teks: "Memeriksa wajah..." });

    try {
        const fd = new FormData();
        fd.append("selfie", await perkecilGambar(file, 800));

        const res = await fetch("/api/ai/face-check", { method: "POST", body: fd });
        const hasil = await res.json();

        if (!hasil.ok) {
            // Berbeda dari OCR: tanpa embedding, tamu tidak bisa lewat gate
            // secara biometrik. Jadi ini harus menahan tombol lanjut.
            setStatusWajah({
                tone: "error",
                teks: hasil.message ?? "Wajah tidak memenuhi syarat",
            });
            return;
        }

        setFaceId(hasil.faceId);
        setStatusWajah({ tone: "success", teks: "Wajah terdeteksi & siap didaftarkan" });
    } catch {
        setStatusWajah({ tone: "error", teks: "Gagal menghubungi server, coba lagi" });
    } finally {
        setSedangCekWajah(false);
    }
};
```

---

## Suntingan 4 — Badge mengikuti respons nyata

**Baris 742–744** (badge KTP) — ganti badge yang hardcoded:

```tsx
{/* sebelumnya: <VerifBadge tone="success">KTP Terdeteksi</VerifBadge> */}
{statusKtp && (
    <VerifBadge tone={statusKtp.tone}>{statusKtp.teks}</VerifBadge>
)}
```

**Baris 861–863** (badge selfie):

```tsx
{/* sebelumnya: <VerifBadge tone="success">Wajah Terdeteksi</VerifBadge> */}
{statusWajah && (
    <VerifBadge tone={statusWajah.tone}>{statusWajah.teks}</VerifBadge>
)}
```

**Baris 1307** (kartu konfirmasi Step 3) — ganti `"Siap enrollment"` yang
hardcoded dengan status sebenarnya:

```tsx
{faceId ? (
    <VerifBadge tone="success">Siap enrollment</VerifBadge>
) : (
    <VerifBadge tone="error">Wajah belum terverifikasi</VerifBadge>
)}
```

Terakhir, tambahkan `faceId` ke daftar `dataKurang` (sekitar baris 590) supaya
tombol kirim tetap tertahan ketika selfie terunggah tapi enrollment gagal:

```tsx
if (!fotoSelfie) dataKurang.push("Foto selfie");
if (fotoSelfie && !faceId) dataKurang.push("Verifikasi wajah (ulangi foto selfie)");
```

Dan di `validasiStep1` (baris 520):

```tsx
if (!fotoSelfie) return alert("Foto selfie wajib diunggah untuk face enrollment!"), false;
if (!faceId) return alert("Wajah belum berhasil diverifikasi. Mohon unggah ulang foto selfie."), false;
if (sedangScanKtp || sedangCekWajah) return alert("Mohon tunggu proses pemeriksaan foto selesai."), false;
```

---

## Suntingan 5 — Perbaikan bug: berkas rombongan hilang

Di `handleSubmit` baris 394–396:

```tsx
if (jikaRombongan) {
    formDataBaru.append("anggotaRombongan", JSON.stringify(dataForm.anggotaRombongan));
}
```

`dataForm.anggotaRombongan` memuat objek `File` pada field `ktp` dan `selfie`.
`JSON.stringify` mengubah `File` menjadi `{}` — jadi **KTP dan selfie setiap
anggota rombongan hilang sebelum permintaan dikirim**. Server tidak pernah
menerimanya, dan tidak ada pesan error apa pun.

Padahal anggota rombongan juga melewati kelima gate, jadi mereka butuh
enrollment wajah sendiri.

Ganti blok tersebut dengan:

```tsx
if (jikaRombongan) {
    // Kirim hanya data teks + rujukan hasil AI. Objek File tidak bisa
    // melewati JSON.stringify — itulah sebabnya versi sebelumnya kehilangan
    // berkas anggota rombongan tanpa gejala.
    const anggotaUntukKirim = dataForm.anggotaRombongan.map((a) => ({
        nama: a.nama,
        email: a.email,
        noTelp: a.noTelp,
        nik: a.nik,
        ktpScanId: a.ktpScanId ?? null,
        faceId: a.faceId ?? null,
    }));
    formDataBaru.append("anggotaRombongan", JSON.stringify(anggotaUntukKirim));
}

// Rujukan hasil AI tamu utama
if (ktpScanId) formDataBaru.append("ktpScanId", ktpScanId);
if (faceId) formDataBaru.append("faceId", faceId);
```

Agar `ktpScanId` dan `faceId` per anggota terisi, perluas bentuk state anggota
(baris 357 dan 487) dengan dua field:

```tsx
{ nama: "", email: "", noTelp: "", nik: "",
  ktp: null as File | null, selfie: null as File | null,
  ktpPreview: null as string | null, selfiePreview: null as string | null,
  ktpScanId: null as string | null, faceId: null as string | null }
```

lalu ganti kedua handler anggota (baris 491–509):

```tsx
const handleUploadKtpAnggota = async (file: File, index: number) => {
    if (!file) return;
    const preview = URL.createObjectURL(file);
    setDataForm((d) => {
        const arr = [...d.anggotaRombongan];
        arr[index] = { ...arr[index], ktp: file, ktpPreview: preview, ktpScanId: null };
        return { ...d, anggotaRombongan: arr };
    });

    try {
        const fd = new FormData();
        fd.append("ktp", await perkecilGambar(file, 1280));
        const hasil = await (await fetch("/api/ai/ktp-scan", { method: "POST", body: fd })).json();
        if (!hasil.ok) return;

        setDataForm((d) => {
            const arr = [...d.anggotaRombongan];
            arr[index] = {
                ...arr[index],
                ktpScanId: hasil.scanId,
                nama: arr[index].nama || (hasil.nama ?? ""),
                nik: arr[index].nik || (hasil.nik ?? ""),
            };
            return { ...d, anggotaRombongan: arr };
        });
    } catch {
        // Biarkan tamu mengisi manual.
    }
};

const handleUploadSelfieAnggota = async (file: File, index: number) => {
    if (!file) return;
    const preview = URL.createObjectURL(file);
    setDataForm((d) => {
        const arr = [...d.anggotaRombongan];
        arr[index] = { ...arr[index], selfie: file, selfiePreview: preview, faceId: null };
        return { ...d, anggotaRombongan: arr };
    });

    try {
        const fd = new FormData();
        fd.append("selfie", await perkecilGambar(file, 800));
        const hasil = await (await fetch("/api/ai/face-check", { method: "POST", body: fd })).json();
        if (!hasil.ok) return;

        setDataForm((d) => {
            const arr = [...d.anggotaRombongan];
            arr[index] = { ...arr[index], faceId: hasil.faceId };
            return { ...d, anggotaRombongan: arr };
        });
    } catch {
        // Dibiarkan; validasi akan menahan submit.
    }
};
```

---

## Suntingan 6 — QR memakai token, bukan ID berurutan

Di `handleSubmit` (baris 409–412):

```tsx
if (result.ok) {
    setIdKunjungan(result.data.kodeKunjungan ?? `PKC-${String(result.data.id).padStart(4, "0")}`);
    setTiketToken(result.data.tiketToken ?? "");
    setBerhasilSubmit(true);
}
```

Lalu di layar sukses, baris 624:

```tsx
{/* sebelumnya: <QRCodeSVG value={idKunjungan} ... /> */}
<QRCodeSVG value={tiketToken || idKunjungan} size={180} level={"H"} includeMargin={true} />
```

`idKunjungan` tetap ditampilkan sebagai teks di bawah QR — tidak masalah,
karena kode itu memang hanya label yang dibaca manusia. Yang berubah: isi QR
kini token acak 256 bit, sehingga tiket orang lain tidak bisa ditebak dengan
mengubah nomor urutnya.

---

## Fungsi bantu: perkecil gambar sebelum unggah

Letakkan di luar komponen, di bawah `hitungDurasi` (sekitar baris 338):

```tsx
/**
 * Perkecil gambar di browser sebelum diunggah.
 *
 * Ini perbaikan latensi yang paling besar hasilnya untuk usaha paling kecil.
 * Foto kamera ponsel 4000 px tidak membuat OCR lebih akurat — PaddleOCR
 * me-resize-nya lagi di server — tapi membuat unggahan di jaringan pabrik
 * memakan beberapa detik. 1280 px cukup untuk e-KTP, 800 px untuk wajah.
 *
 * Kalau browser gagal memproses (format tak didukung), file asli dikembalikan
 * apa adanya supaya alur tidak pernah berhenti karena optimasi.
 */
async function perkecilGambar(file: File, lebarMaks: number): Promise<File> {
    try {
        const bitmap = await createImageBitmap(file);
        if (bitmap.width <= lebarMaks) {
            bitmap.close();
            return file;
        }

        const skala = lebarMaks / bitmap.width;
        const kanvas = document.createElement("canvas");
        kanvas.width = lebarMaks;
        kanvas.height = Math.round(bitmap.height * skala);

        const ctx = kanvas.getContext("2d");
        if (!ctx) return file;
        ctx.drawImage(bitmap, 0, 0, kanvas.width, kanvas.height);
        bitmap.close();

        const blob = await new Promise<Blob | null>((resolve) =>
            kanvas.toBlob(resolve, "image/jpeg", 0.92)
        );
        if (!blob) return file;

        return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", {
            type: "image/jpeg",
        });
    } catch {
        return file;
    }
}
```

> **Catatan untuk uji paritas.** Perkecilan ini mengubah piksel yang diterima
> model. Jalankan `ai-service/test_paritas.py` **dan** satu putaran uji lewat
> formulir sungguhan, lalu bandingkan. Kalau akurasi NIK turun setelah
> perkecilan, naikkan `lebarMaks` ke 1600 untuk KTP. Angka yang Anda pakai
> akhirnya layak dicantumkan di Bab III sebagai bagian konfigurasi sistem.

---

## Yang masih perlu Anda putuskan

**Field "Gedung Tujuan" tidak ada di formulir.** Backend membutuhkannya untuk
mengarahkan tamu dan sebagai salah satu kriteria DSS. Sementara ini diturunkan
dari departemen lewat peta `GEDUNG_PER_DEPARTEMEN` di `app/api/tamu/route.ts`.
Kalau satu departemen bisa menempati lebih dari satu gedung, tambahkan satu
`select` di Step 2 dan kirim field `gedungTujuan`.

**Daftar departemen masih hardcoded** di `DAFTAR_DEPARTEMEN` (baris 93–104),
sementara teks di bawah dropdown berbunyi "Data departemen terhubung ke sistem
internal perusahaan". Salah satunya perlu diselaraskan sebelum UAT — penguji
cenderung memeriksa klaim semacam ini.
