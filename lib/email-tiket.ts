/**
 * Pengiriman email tiket kunjungan.
 *
 * Tiga perubahan dari versi lama:
 *
 *  1. QR dibuat lokal (lib/ticket.ts) dan dilampirkan sebagai `cid`, bukan
 *     ditarik dari api.qrserver.com. Selain tidak mengirim ID kunjungan ke
 *     pihak ketiga, ini juga satu-satunya cara yang andal: Gmail dan Outlook
 *     memblokir `<img src="data:...">`, jadi data URI tidak bisa dipakai.
 *
 *  2. Isi QR adalah tiketToken, bukan "PKC-0001".
 *
 *  3. Departemen karyawan tidak lagi ditampilkan ke tamu, mengikuti aturan
 *     privasi sistem. Gedung tujuan tetap ditampilkan karena tamu memang
 *     perlu tahu ke mana harus datang — pembedaan ini sebaiknya ditulis
 *     eksplisit di subbab privasi skripsi, supaya konsisten dengan aturan
 *     yang diterapkan pada AI Assistant.
 */

import nodemailer from "nodemailer";
import { buatQrPng } from "./ticket";

// Gmail SMTP eksplisit: 465 + secure:true (JANGAN campur 465 dengan secure:false).
// Timeout agar GAGAL CEPAT, bukan menggantung ratusan detik saat jaringan memblokir SMTP.
const transporter = nodemailer.createTransport({
  host: "smtp.gmail.com",
  port: 465,
  secure: true,
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS,
  },
  connectionTimeout: 10_000,
  greetingTimeout: 10_000,
  socketTimeout: 15_000,
});

export type PenerimaTiket = {
  email: string;
  nama: string;
};

export type DataTiket = {
  kodeKunjungan: string;
  tiketToken: string;
  tujuanKunjungan: string;
  gedungTujuan: string;
  karyawanDituju: string;
  tanggalCheckIn: string; // YYYY-MM-DD
  jamCheckIn: string; // HH:mm
};

function formatTanggalIndo(iso: string): string {
  if (!iso) return "-";
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  const bulan = [
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember",
  ];
  return `${String(d).padStart(2, "0")} ${bulan[m - 1]} ${y}`;
}

/** Cegah injeksi HTML dari data yang diisi tamu. */
function escapeHtml(teks: string): string {
  return String(teks ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function susunHtml(penerima: PenerimaTiket, tiket: DataTiket): string {
  const baris = (label: string, nilai: string) => `
    <tr>
      <td style="padding:10px 0;color:#666;border-bottom:1px solid #eee;">${escapeHtml(label)}</td>
      <td style="font-weight:bold;border-bottom:1px solid #eee;">${escapeHtml(nilai || "-")}</td>
    </tr>`;

  return `
  <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;border:1px solid #e0e0e0;border-radius:8px;overflow:hidden;">
    <div style="background-color:#166534;color:#ffffff;padding:20px;text-align:center;">
      <h2 style="margin:0;font-size:24px;font-weight:bold;">Tiket Kunjungan Tamu</h2>
      <p style="margin:8px 0 0 0;font-size:14px;">PT Pupuk Kujang Cikampek</p>
    </div>

    <div style="padding:30px;color:#333;background-color:#ffffff;">
      <p>Halo <strong>${escapeHtml(penerima.nama)}</strong>,</p>
      <p>Registrasi kunjungan Anda telah diterima. Berikut detail rencana kunjungan Anda:</p>

      <table style="width:100%;margin-top:20px;border-collapse:collapse;">
        ${baris("ID Kunjungan", tiket.kodeKunjungan)}
        ${baris("Tujuan Kunjungan", tiket.tujuanKunjungan)}
        ${baris("Karyawan Dituju", tiket.karyawanDituju)}
        ${baris("Gedung Tujuan", tiket.gedungTujuan)}
        ${baris("Rencana Check-in", `${formatTanggalIndo(tiket.tanggalCheckIn)} - ${tiket.jamCheckIn} WIB`)}
      </table>

      <div style="margin-top:30px;padding:25px;border:2px dashed #16a34a;text-align:center;border-radius:12px;background-color:#f0fdf4;">
        <p style="font-size:16px;font-weight:bold;color:#15803d;margin:0 0 15px 0;">QR CODE AKSES</p>
        <img src="cid:qr-tiket" alt="QR Code Tiket" width="220" height="220"
             style="display:block;margin:0 auto;border:4px solid #ffffff;box-shadow:0 2px 8px rgba(0,0,0,0.1);" />
        <p style="font-size:18px;font-weight:bold;color:#15803d;margin-top:15px;letter-spacing:1px;">
          ${escapeHtml(tiket.kodeKunjungan)}
        </p>
        <div style="margin-top:15px;padding-top:15px;border-top:1px solid #e0e0e0;">
          <p style="font-size:13px;color:#444;line-height:1.5;margin:0;">
            Tunjukkan QR Code ini kepada petugas keamanan di <strong>Gate Utama</strong> saat tiba
            di lokasi, lalu lakukan verifikasi wajah. QR yang sama dipakai di seluruh gate
            sampai check-out.
          </p>
        </div>
      </div>

      <div style="margin-top:24px;padding:16px;background-color:#fffbeb;border:1px solid #fde68a;border-radius:10px;">
        <p style="font-size:12px;color:#92400e;line-height:1.6;margin:0;">
          <strong>Perhatian.</strong> Email ini menandakan registrasi sudah diterima, bukan bahwa
          kunjungan sudah disetujui. Anda akan menerima pemberitahuan terpisah setelah pihak yang
          dituju memberi keputusan. Jangan membagikan QR Code ini kepada siapa pun — QR ini
          terhubung dengan data biometrik Anda.
        </p>
      </div>

      <p style="margin-top:30px;font-size:12px;color:#888;text-align:center;">
        &copy; ${new Date().getFullYear()} PT Pupuk Kujang Cikampek - E-Visitor System
      </p>
    </div>
  </div>`;
}

/**
 * Kirim tiket ke seluruh penerima.
 *
 * Tidak pernah melempar error: kegagalan kirim email tidak boleh menggagalkan
 * registrasi yang datanya sudah tersimpan. Hasil per penerima dikembalikan
 * supaya route bisa mencatatnya.
 */
export async function kirimTiket(
  penerimaDaftar: PenerimaTiket[],
  tiket: DataTiket
): Promise<{ terkirim: number; gagal: Array<{ email: string; alasan: string }> }> {
  if (penerimaDaftar.length === 0) return { terkirim: 0, gagal: [] };

  let qrPng: Buffer;
  try {
    qrPng = await buatQrPng(tiket.tiketToken);
  } catch (e) {
    return {
      terkirim: 0,
      gagal: penerimaDaftar.map((p) => ({
        email: p.email,
        alasan: `Gagal membuat QR: ${(e as Error).message}`,
      })),
    };
  }

  const gagal: Array<{ email: string; alasan: string }> = [];
  let terkirim = 0;

  // Dikirim berurutan: Gmail membatasi koneksi paralel, dan jumlah penerima
  // satu registrasi selalu kecil (tamu + anggota rombongan).
  for (const penerima of penerimaDaftar) {
    try {
      await transporter.sendMail({
        from: `"Admin Kunjungan PT Pupuk Kujang" <${process.env.EMAIL_USER}>`,
        to: penerima.email,
        subject: `Tiket Kunjungan ${tiket.kodeKunjungan} - PT Pupuk Kujang`,
        html: susunHtml(penerima, tiket),
        attachments: [
          {
            filename: `qr-${tiket.kodeKunjungan}.png`,
            content: qrPng,
            cid: "qr-tiket", // dirujuk oleh <img src="cid:qr-tiket">
            contentType: "image/png",
          },
        ],
      });
      terkirim += 1;
    } catch (e) {
      gagal.push({ email: penerima.email, alasan: (e as Error).message });
    }
  }

  return { terkirim, gagal };
}

// ───────────────────────────── EMAIL PENOLAKAN ──────────────────────────────

export type DataPenolakan = {
  kodeKunjungan: string;
  alasan: string;
  karyawanDituju: string;
  tanggalKunjungan: Date | string;
};

/** Format tanggal (Date atau ISO) ke "DD Bulan YYYY" zona Asia/Jakarta. */
function formatTanggalPenolakan(nilai: Date | string): string {
  if (!nilai) return "-";
  const d = nilai instanceof Date ? nilai : new Date(nilai);
  if (Number.isNaN(d.getTime())) return typeof nilai === "string" ? nilai : "-";
  return d.toLocaleDateString("id-ID", {
    weekday: undefined,
    day: "2-digit",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  });
}

function susunHtmlPenolakan(
  penerima: PenerimaTiket,
  data: DataPenolakan
): string {
  const baris = (label: string, nilai: string) => `
    <tr>
      <td style="padding:10px 0;color:#666;border-bottom:1px solid #eee;">${escapeHtml(label)}</td>
      <td style="font-weight:bold;border-bottom:1px solid #eee;">${escapeHtml(nilai || "-")}</td>
    </tr>`;

  const kotakAlasan = data.alasan
    ? `
      <div style="margin-top:20px;padding:16px;background-color:#fef2f2;border:1px solid #fecaca;border-radius:10px;">
        <p style="font-size:13px;color:#7f1d1d;line-height:1.6;margin:0;">
          <strong>Alasan penolakan:</strong><br />
          ${escapeHtml(data.alasan)}
        </p>
      </div>`
    : "";

  return `
  <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;border:1px solid #e0e0e0;border-radius:8px;overflow:hidden;">
    <div style="background-color:#991b1b;color:#ffffff;padding:20px;text-align:center;">
      <h2 style="margin:0;font-size:22px;font-weight:bold;">Kunjungan Ditolak</h2>
      <p style="margin:8px 0 0 0;font-size:14px;">PT Pupuk Kujang Cikampek</p>
    </div>

    <div style="padding:30px;color:#333;background-color:#ffffff;">
      <p>Halo <strong>${escapeHtml(penerima.nama)}</strong>,</p>
      <p>
        Mohon maaf, permohonan kunjungan Anda ke PT Pupuk Kujang Cikampek
        <strong>tidak disetujui</strong>. Berikut detailnya:
      </p>

      <table style="width:100%;margin-top:20px;border-collapse:collapse;">
        ${baris("ID Kunjungan", data.kodeKunjungan)}
        ${baris("Karyawan Dituju", data.karyawanDituju)}
        ${baris("Tanggal Kunjungan", formatTanggalPenolakan(data.tanggalKunjungan))}
      </table>

      ${kotakAlasan}

      <div style="margin-top:24px;padding:16px;background-color:#f9fafb;border:1px solid #e5e7eb;border-radius:10px;">
        <p style="font-size:13px;color:#374151;line-height:1.6;margin:0;">
          Jika Anda merasa keputusan ini perlu ditinjau kembali, silakan
          menghubungi langsung karyawan yang dituju atau mengajukan ulang
          permohonan kunjungan pada jadwal lain melalui kanal registrasi kami.
        </p>
      </div>

      <p style="margin-top:30px;font-size:12px;color:#888;text-align:center;">
        &copy; ${new Date().getFullYear()} PT Pupuk Kujang Cikampek - E-Visitor System
      </p>
    </div>
  </div>`;
}

/**
 * Kirim email penolakan kunjungan. Sama seperti `kirimTiket`, kegagalan
 * kirim email tidak melempar error — hasil per penerima dikembalikan.
 */
export async function kirimPenolakan(
  penerimaDaftar: PenerimaTiket[],
  data: DataPenolakan
): Promise<{ terkirim: number; gagal: Array<{ email: string; alasan: string }> }> {
  if (penerimaDaftar.length === 0) return { terkirim: 0, gagal: [] };

  const gagal: Array<{ email: string; alasan: string }> = [];
  let terkirim = 0;

  for (const penerima of penerimaDaftar) {
    try {
      await transporter.sendMail({
        from: `"Admin Kunjungan PT Pupuk Kujang" <${process.env.EMAIL_USER}>`,
        to: penerima.email,
        subject: `Kunjungan ${data.kodeKunjungan} Ditolak - PT Pupuk Kujang`,
        html: susunHtmlPenolakan(penerima, data),
      });
      terkirim += 1;
    } catch (e) {
      gagal.push({ email: penerima.email, alasan: (e as Error).message });
    }
  }

  return { terkirim, gagal };
}

// ──────────────────────── EMAIL PERPANJANGAN CHECK-OUT ───────────────────────

export type DataPerpanjangan = {
  kodeKunjungan: string;
  karyawanDituju: string;
  /** Jam check-out baru (Date atau ISO). */
  waktuCheckOutBaru: Date | string;
  /** Nama karyawan yang menyetujui perpanjangan. */
  diperpanjangOleh: string;
};

/** Format Date/ISO → "DD Bulan YYYY, HH.mm WIB". */
function formatWaktuLengkap(nilai: Date | string): string {
  const d = nilai instanceof Date ? nilai : new Date(nilai);
  if (Number.isNaN(d.getTime())) return typeof nilai === "string" ? nilai : "-";
  const tgl = d.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  });
  const jam = d.toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  });
  return `${tgl}, ${jam} WIB`;
}

function susunHtmlPerpanjangan(penerima: PenerimaTiket, data: DataPerpanjangan): string {
  const baris = (label: string, nilai: string) => `
    <tr>
      <td style="padding:10px 0;color:#666;border-bottom:1px solid #eee;">${escapeHtml(label)}</td>
      <td style="font-weight:bold;border-bottom:1px solid #eee;">${escapeHtml(nilai || "-")}</td>
    </tr>`;

  return `
  <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;border:1px solid #e0e0e0;border-radius:8px;overflow:hidden;">
    <div style="background-color:#1d4ed8;color:#ffffff;padding:20px;text-align:center;">
      <h2 style="margin:0;font-size:22px;font-weight:bold;">Waktu Check-out Diperpanjang</h2>
      <p style="margin:8px 0 0 0;font-size:14px;">PT Pupuk Kujang Cikampek</p>
    </div>

    <div style="padding:30px;color:#333;background-color:#ffffff;">
      <p>Halo <strong>${escapeHtml(penerima.nama)}</strong>,</p>
      <p>
        Batas waktu check-out kunjungan Anda telah <strong>diperpanjang</strong>. QR tiket
        Anda yang lama tetap berlaku — tidak perlu tiket baru. Berikut detailnya:
      </p>

      <table style="width:100%;margin-top:20px;border-collapse:collapse;">
        ${baris("ID Kunjungan", data.kodeKunjungan)}
        ${baris("Karyawan Dituju", data.karyawanDituju)}
        ${baris("Batas Check-out Baru", formatWaktuLengkap(data.waktuCheckOutBaru))}
        ${baris("Diperpanjang Oleh", data.diperpanjangOleh)}
      </table>

      <div style="margin-top:24px;padding:16px;background-color:#eff6ff;border:1px solid #bfdbfe;border-radius:10px;">
        <p style="font-size:13px;color:#1e40af;line-height:1.6;margin:0;">
          Pastikan Anda menyelesaikan kunjungan dan melakukan check-out sebelum batas waktu baru
          di atas. Setelah batas itu terlewati, tiket kembali tidak berlaku di seluruh gate.
        </p>
      </div>

      <p style="margin-top:30px;font-size:12px;color:#888;text-align:center;">
        &copy; ${new Date().getFullYear()} PT Pupuk Kujang Cikampek - E-Visitor System
      </p>
    </div>
  </div>`;
}

/**
 * Kirim email pemberitahuan perpanjangan jam check-out. Seperti fungsi lain
 * di berkas ini, kegagalan kirim tidak melempar error.
 */
export async function kirimPerpanjangan(
  penerimaDaftar: PenerimaTiket[],
  data: DataPerpanjangan
): Promise<{ terkirim: number; gagal: Array<{ email: string; alasan: string }> }> {
  if (penerimaDaftar.length === 0) return { terkirim: 0, gagal: [] };

  const gagal: Array<{ email: string; alasan: string }> = [];
  let terkirim = 0;

  for (const penerima of penerimaDaftar) {
    try {
      await transporter.sendMail({
        from: `"Admin Kunjungan PT Pupuk Kujang" <${process.env.EMAIL_USER}>`,
        to: penerima.email,
        subject: `Perpanjangan Check-out ${data.kodeKunjungan} - PT Pupuk Kujang`,
        html: susunHtmlPerpanjangan(penerima, data),
      });
      terkirim += 1;
    } catch (e) {
      gagal.push({ email: penerima.email, alasan: (e as Error).message });
    }
  }

  return { terkirim, gagal };
}
