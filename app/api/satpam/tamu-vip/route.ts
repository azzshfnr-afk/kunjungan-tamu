import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { gedungUntukDepartemen } from "@/lib/departemen";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/satpam/tamu-vip — pendaftaran Tamu VIP.
 *
 * VIP didaftarkan oleh petugas keamanan ATAU admin departemen/super admin
 * (bukan form publik). Form VIP HANYA: asal instansi, no. telp perwakilan,
 * waktu kunjungan, tujuan kunjungan, jumlah tamu, departemen dituju — TANPA
 * nama lengkap, KTP, selfie, biometrik, QR/tiket. Akses masuk memakai 1 kartu
 * NFC (nomor kartu). VIP TIDAK lewat DSS/approval biometrik/gate wajah; data
 * hanya tersimpan sebagai riwayat dengan status sederhana Dijadwalkan→Selesai.
 */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      asalInstansi,
      tujuanKunjungan,
      noTelp,
      departemen,       // departemen dituju (pengganti karyawanDituju)
      waktuKunjungan,   // ISO string rencana kunjungan (opsional)
      aksesAktif,
      nfcId,            // nomor kartu NFC
      jumlahTamu,       // angka total tamu rombongan
    } = body;

    const jamTap = new Date().toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Jakarta",
    });

    // Jumlah tamu disimpan sebagai angka, bukan baris AnggotaRombongan dummy.
    const totalTamu = Math.max(0, parseInt(String(jumlahTamu), 10) || 0);

    // Label identitas VIP TANPA nama orang (opsi B — namaTamu tetap NOT NULL).
    const instansi = (asalInstansi || "").trim();
    const namaTamuVip = instansi ? `Tamu VIP — ${instansi}` : "Tamu VIP";

    // Gedung tujuan diturunkan dari departemen dituju; bila ada daftar akses
    // spesifik, pakai gedung spesifik pertama di luar "Gate Utama".
    let gedungTujuanUtama = await gedungUntukDepartemen(departemen);
    if (aksesAktif) {
      const listGedung = String(aksesAktif)
        .split(",")
        .map((g: string) => g.trim());
      const gedungSpesifik = listGedung.find(
        (g: string) => g && g.toLowerCase() !== "gate utama"
      );
      if (gedungSpesifik) gedungTujuanUtama = gedungSpesifik;
    }

    const waktuKunjunganDate = waktuKunjungan ? new Date(waktuKunjungan) : null;

    const tamuVip = await prisma.tamu.create({
      data: {
        namaTamu: namaTamuVip,
        asalInstansi: instansi || "Tamu VIP",
        tujuanKunjungan: tujuanKunjungan || "VIP Access",
        noTelp: noTelp || null,
        departemen: (departemen || "").trim() || null,
        gedungTujuan: gedungTujuanUtama,
        tipeTamu: "vip",

        // Rencana kunjungan + status sederhana (Dijadwalkan → Selesai).
        tanggalKunjungan: waktuKunjunganDate,
        waktuKunjungan: waktuKunjunganDate,
        statusKunjungan: "Dijadwalkan",

        // waktuCheckIn/Out NOT NULL di skema; aktual diisi saat hari-H.
        waktuCheckIn: waktuKunjunganDate ?? new Date(),
        waktuCheckOut: waktuKunjunganDate ?? new Date(),

        // Akses masuk via kartu NFC (nomor kartu) + daftar hak akses.
        nfcId: nfcId || null,
        aksesAktif: aksesAktif || "Gate Utama",
        riwayatTap: `Didaftarkan (${jamTap})`,

        jumlahTamu: totalTamu,

        // VIP tidak lewat biometrik/tiket/approval: nik/email/KTP/selfie/tiket
        // sengaja dibiarkan null, statusAkses pakai default enum.
      },
    });

    return NextResponse.json({ ok: true, data: tamuVip });
  } catch (error) {
    console.error("==== ERROR BIKIN VIP DI DATABASE ====", error);
    return NextResponse.json(
      { ok: false, message: "Gagal Database!" },
      { status: 500 }
    );
  }
}
