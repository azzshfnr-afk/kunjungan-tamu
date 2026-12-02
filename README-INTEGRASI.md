# Integrasi Modul AI ke Backend E-Visitor Management

Kode integrasi untuk skripsi *Pengembangan E-Visitor Management berbasis
Autentikasi Biometrik untuk Kunjungan Tamu di PT Pupuk Kujang*.

Disesuaikan dengan stack yang Anda pakai — Next.js App Router, Prisma, MySQL,
nodemailer — dan dengan formulir registrasi yang sudah ada, sehingga route
lama, dashboard, dan `logTracking` tetap berjalan selama masa transisi.

---

## Isi

```
prisma/
  schema-additions.prisma      tempel ke schema.prisma Anda, lalu migrate

lib/
  ai-client.ts                 satu pintu ke FastAPI: API key, timeout, error bertipe
  nik.ts                       validasi NIK 16 digit + hash untuk dedup identitas
  storage.ts                   simpan berkas identitas DI LUAR /public
  ticket.ts                    token tiket acak + QR PNG untuk email
  email-tiket.ts               email tiket dengan QR sebagai lampiran cid
  auth-guard.ts                penjaga akses + pembatas laju

app/api/
  ai/ktp-scan/route.ts         YOLOv10n + PaddleOCR → auto-fill formulir
  ai/face-check/route.ts       InsightFace → quality gate + embedding
  tamu/route.ts                registrasi (POST), daftar (GET), persetujuan (PATCH)
  gate/verify/route.ts         verifikasi biometrik di lima gate
  dss/evaluate/route.ts        rekomendasi TOPSIS
  assistant/chat/route.ts      AI Assistant (RAG + LLM)
  berkas/[...path]/route.ts    penyaji foto identitas dengan autentikasi

ai-service/
  main.py                      kelima model dalam satu FastAPI
  build_index.py               bangun index RAG dari Knowledge Base
  test_paritas.py              uji: hasil lewat API == hasil di notebook
  requirements.txt             baca catatan di dalamnya sebelum pip install
  knowledge_base/              contoh dokumen untuk RAG

PATCH-FRONTEND.md              enam suntingan untuk page.tsx (termasuk 1 bug)
.env.example                   seluruh konfigurasi, termasuk ambang model
```

---

## Arsitektur

```
Next.js  ──┬── halaman tamu (registrasi, chatbot)
           └── dashboard karyawan & layar gate petugas
                        │
                        │  session/JWT
                        ▼
           Route API Next.js ──────────────► MySQL (Prisma)
                        │
                        │  HTTP internal + X-API-Key
                        ▼
           AI Service FastAPI  (model dimuat sekali saat startup)
             ├── YOLOv10n            deteksi & crop e-KTP
             ├── PP-OCRv5_mobile     Nama & NIK
             ├── buffalo_l           embedding & verifikasi wajah
             ├── TOPSIS              rekomendasi kunjungan
             └── RAG + LLM           AI Assistant
```

Dua aturan yang dipegang di sepanjang kode:

**Frontend tidak pernah memanggil FastAPI langsung.** Semua lewat route
Next.js, supaya autentikasi, audit, dan penyimpanan terjadi di satu tempat.

**AI service tidak pernah menyentuh database.** Embedding dikirim bolak-balik
sebagai base64, jadi service bisa di-restart kapan saja tanpa kehilangan
apa pun kecuali cache memori.

---

## Urutan pemasangan

### 1. Database

```bash
# Tempel isi prisma/schema-additions.prisma ke prisma/schema.prisma,
# termasuk blok "TEMPEL KE MODEL YANG SUDAH ADA" di bagian bawahnya.
npx prisma migrate dev --name integrasi_ai
npx prisma generate
```

### 2. Dependensi Next.js

```bash
npm i qrcode
npm i -D @types/qrcode
```

### 3. Environment

```bash
cp .env.example .env.local        # untuk Next.js
cp .env.example ai-service/.env   # untuk FastAPI
openssl rand -hex 32              # isi NIK_PEPPER
openssl rand -hex 32              # isi AI_SERVICE_API_KEY (sama di kedua berkas)
echo "storage/" >> .gitignore
```

### 4. AI service

```bash
cd ai-service
python -m venv .venv && source .venv/bin/activate
# BACA DULU catatan di requirements.txt soal versi
pip install -r requirements.txt

mkdir -p models
# Salin bobot YOLOv10n hasil training Anda ke models/yolov10n-ktp.pt

python build_index.py                     # bangun index RAG
uvicorn main:app --host 127.0.0.1 --port 8001 --workers 1
curl http://127.0.0.1:8001/healthz        # semua model harus terbaca
```

### 5. Uji paritas — **jangan dilewati**

```bash
python test_paritas.py --api-key "$AI_SERVICE_API_KEY"
```

Angka yang keluar harus **sama** dengan hasil pengujian model di notebook
Anda. Kalau berbeda, penyebabnya hampir selalu preprocessing: urutan kanal
BGR/RGB, resize di sisi klien, atau rotasi EXIF. Selesaikan dulu sebelum
melanjutkan — kalau tidak, angka di Bab IV tidak lagi mewakili sistem yang
sebenarnya dipakai.

### 6. Frontend

Terapkan enam suntingan di `PATCH-FRONTEND.md`. Suntingan 5 adalah perbaikan
bug yang membuat KTP dan selfie anggota rombongan hilang sebelum sampai ke
server.

### 7. Jalankan dan telusuri satu alur penuh

```bash
npm run dev
```

Registrasi → OCR auto-fill → enrollment wajah → persetujuan karyawan →
QR tiket → lima gate → check-out.

---

## Perubahan yang mengandung keputusan desain

Enam hal di bawah ini mengubah struktur, bukan hanya menambah fitur. Semuanya
muncul dari pemeriksaan `route.ts` dan `page.tsx` Anda.

**1. Identitas orang dipisah dari kunjungan.** `Tamu` sebelumnya memuat data
orang (`nik`, `namaTamu`) dan data kunjungan (`tanggalKunjungan`,
`aktualCheckIn`) dalam satu baris. Karena setiap kunjungan membuat baris baru,
embedding wajah tidak punya tempat untuk dibagikan antar kunjungan — padahal
keputusan Anda adalah tamu terdaftar tidak perlu enrollment ulang. Sekarang
`IdentitasTamu` menampung orang beserta wajahnya, dan `Tamu` menjadi kunjungan
yang merujuk ke sana.

**2. Verifikasi di tiket rombongan bukan 1:1.** Satu tiket dipakai beberapa
orang, jadi membandingkan wajah terhadap satu embedding akan menolak anggota
yang sah. `gate/verify` menyusun kandidat dari semua orang pada tiket itu:
satu orang → 1:1, rombongan → identifikasi dalam kelompok kecil tersebut.

**3. Foto KTP keluar dari `public/`.** Di route lama, foto e-KTP ditulis ke
`public/uploads`, sehingga bisa diunduh siapa pun yang punya URL-nya, tanpa
login dan tanpa jejak. Sekarang disimpan di `STORAGE_DIR` dan hanya bisa
dibaca lewat `/api/berkas/...` yang memeriksa sesi.

**4. QR memakai token acak.** Isi QR sebelumnya `PKC-0001` — berurutan dan
bisa diketik orang lain. Sekarang token acak 256 bit yang tersimpan di
`Tamu.tiketToken`. QR juga di-generate lokal, bukan lewat `api.qrserver.com`,
sehingga ID kunjungan tidak dikirim ke pihak ketiga dan tiket tidak rusak
ketika layanan itu mati.

**5. `GET /api/tamu` ditutup.** Tanpa parameter, route lama mengembalikan
seluruh data tamu termasuk NIK, email, dan nomor telepon — tanpa autentikasi
apa pun. Jalur itu sekarang memerlukan sesi; jalur `?email=` tetap terbuka
tapi hanya memaparkan data milik pemilik email itu, dengan NIK disamarkan.

**6. Status gate jadi enum dengan aturan transisi.** Status teks bebas dan
`lokasi.includes("Lobby")` tidak cukup untuk lima gate. Satu bukti bahwa itu
sudah mulai rapuh: cabang `aksi === "CHECKIN" && statusKunjungan ===
"Check-in"` pada versi lama tidak pernah tereksekusi, karena blok CHECKIN di
atasnya sudah lebih dulu membalas "tiket expired".

Perbaikan kecil lainnya: waktu diparse dengan offset `+07:00` eksplisit
(sebelumnya jadwal bergeser 7 jam bila server berjalan UTC); fallback `|| "-"`
diganti validasi sungguhan sehingga NIK `"-"` tidak lagi lolos; dan departemen
karyawan tidak lagi ditampilkan di email tiket, mengikuti aturan privasi yang
Anda terapkan pada AI Assistant.

---

## Hal yang masih perlu Anda putuskan

| Hal | Keterangan |
|---|---|
| **Bobot kriteria DSS** | `KRITERIA` di `ai-service/main.py` masih berisi bobot contoh. Ganti dengan bobot hasil penelitian Anda — nama kuncinya harus sama dengan yang dikirim `turunkanKriteria()` di `dss/evaluate/route.ts`, kalau tidak bobot akan menempel pada kriteria yang salah tanpa pesan error. |
| **Autentikasi** | `lib/auth-guard.ts` masih memakai token statis dari environment. Sambungkan `ambilSesi()` ke mekanisme yang sudah dipakai dashboard Anda sebelum dipakai banyak petugas. |
| **Gedung tujuan** | Tidak ada di formulir. Sementara diturunkan dari departemen lewat peta di `tamu/route.ts`. Kalau satu departemen menempati beberapa gedung, tambahkan `select` di Step 2. |
| **Retensi data biometrik** | Tetapkan berapa lama foto selfie dan foto KTP disimpan, dan siapa yang boleh membukanya. Data biometrik termasuk data pribadi spesifik menurut UU PDP, jadi ini satu subbab tersendiri. |
| **Departemen di email** | Email tiket kini tidak lagi memuat departemen karyawan, tapi masih memuat gedung tujuan — tamu perlu tahu ke mana datang. Tuliskan alasan pembedaan ini agar konsisten dengan aturan privasi chatbot. |
| **Tamu VIP** | Di luar cakupan penelitian untuk enrollment dan verifikasi wajah. `MetodeVerifikasi.QR_SAJA` sudah disiapkan untuk mencatat akses VIP tanpa biometrik. |

---

## Data yang langsung bisa dipakai untuk Bab IV

Skema ini sengaja menyimpan yang biasanya hilang:

- **`HasilOcrKtp`** — kolom `namaOcr`/`nikOcr` (bacaan model) berpasangan
  dengan `namaFinal`/`nikFinal` (yang dikirim tamu), plus penanda
  `namaDikoreksi`/`nikDikoreksi`. Selisihnya adalah akurasi OCR di lapangan,
  terukur tanpa perlu anotasi manual.
- **`GateEvent`** — setiap percobaan dicatat, termasuk yang ditolak dan yang
  gagal teknis, lengkap dengan `skor`, `ambang`, `modelVersi`, dan
  `latencyMs`. Dari satu tabel ini bisa dihitung FAR/FRR operasional, p50/p95
  latensi per gate, dan porsi manual override.
- **`EvaluasiDss`** — rekomendasi sistem dan keputusan karyawan di kolom
  terpisah. Inilah bukti struktural bahwa keputusan akhir tetap pada manusia.
- **`PesanChat`** — pertanyaan yang gagal dijawab ikut tersimpan, sehingga
  celah Knowledge Base bisa ditemukan dari data, bukan dari dugaan.
- **`test_paritas.py`** — keluarannya langsung menjadi tabel "akurasi notebook
  vs akurasi lewat API".
