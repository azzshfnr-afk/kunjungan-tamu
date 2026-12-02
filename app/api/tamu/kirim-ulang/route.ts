/**
 * POST /api/tamu/kirim-ulang — kirim ulang tiket (QR) ke email tiap peserta.
 *
 *   { email }  — email salah satu peserta (ketua atau anggota) pada kunjungan.
 *
 * Aman: tiket hanya dikirim ke alamat email yang SUDAH tersimpan (bukan ke
 * alamat sembarang dari body). Tiap peserta menerima QR tiketToken miliknya
 * sendiri. Dibatasi laju per IP. Untuk kunjungan lama yang anggotanya belum
 * punya tiketToken, token di-backfill di sini (idempoten).
 */

import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { buatTiketToken } from "@/lib/ticket";
import { kirimTiket, type PenerimaTiket } from "@/lib/email-tiket";
import { ipPemanggil, lewatiBatasLaju } from "@/lib/auth-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Status yang berarti kunjungan sudah disetujui (tiket sah dikirim). */
const STATUS_AKTIF = new Set([
  "DISETUJUI",
  "DI_KAWASAN",
  "DI_AREA_GEDUNG",
  "DI_LOBBY",
  "BERTEMU_KARYAWAN",
  "SELESAI",
]);

export async function POST(request: Request) {
  // 5 permintaan per 10 menit per IP — cukup untuk tamu yang butuh kirim ulang,
  // rapat untuk mencegah penyalahgunaan sebagai pengirim email massal.
  if (!lewatiBatasLaju(`kirim-ulang:${ipPemanggil(request)}`, 5, 10 * 60_000)) {
    return NextResponse.json(
      { ok: false, message: "Terlalu banyak permintaan. Mohon tunggu beberapa menit." },
      { status: 429 }
    );
  }

  let email: string;
  try {
    const body = await request.json();
    email = String((body as { email?: unknown }).email ?? "").trim().toLowerCase();
  } catch {
    return NextResponse.json({ ok: false, message: "Format permintaan tidak dikenali." }, { status: 400 });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ ok: false, message: "Email tidak valid." }, { status: 400 });
  }

  const tamu = await prisma.tamu.findFirst({
    where: { OR: [{ email }, { anggotaRombongan: { some: { email } } }] },
    orderBy: { id: "desc" },
    select: {
      id: true,
      namaTamu: true,
      email: true,
      tiketToken: true,
      statusAkses: true,
      kodeKunjungan: true,
      tujuanKunjungan: true,
      gedungTujuan: true,
      karyawanDituju: true,
      waktuCheckIn: true,
      anggotaRombongan: {
        select: { id: true, nama: true, email: true, tiketToken: true, statusAkses: true },
      },
    },
  });

  if (!tamu) {
    return NextResponse.json({ ok: false, message: "Data kunjungan tidak ditemukan." }, { status: 404 });
  }
  if (!tamu.kodeKunjungan || !STATUS_AKTIF.has(tamu.statusAkses)) {
    return NextResponse.json(
      { ok: false, message: "Tiket hanya bisa dikirim untuk kunjungan yang sudah disetujui." },
      { status: 409 }
    );
  }

  // Kumpulkan peserta yang berhak tiket (status aktif) + pastikan punya token.
  const pesertaTiket: Array<{ penerima: PenerimaTiket; tiketToken: string }> = [];

  if (STATUS_AKTIF.has(tamu.statusAkses) && tamu.email) {
    const tokenKetua = tamu.tiketToken ?? buatTiketToken();
    if (!tamu.tiketToken) {
      await prisma.tamu.update({ where: { id: tamu.id }, data: { tiketToken: tokenKetua } });
    }
    pesertaTiket.push({ penerima: { email: tamu.email, nama: tamu.namaTamu }, tiketToken: tokenKetua });
  }

  for (const a of tamu.anggotaRombongan) {
    const e = (a.email ?? "").trim().toLowerCase();
    if (!e || !STATUS_AKTIF.has(a.statusAkses)) continue;
    const token = a.tiketToken ?? buatTiketToken();
    if (!a.tiketToken) {
      await prisma.anggotaRombongan.update({ where: { id: a.id }, data: { tiketToken: token } });
    }
    pesertaTiket.push({ penerima: { email: e, nama: (a.nama ?? "Anggota Rombongan").trim() }, tiketToken: token });
  }

  if (pesertaTiket.length === 0) {
    return NextResponse.json(
      { ok: false, message: "Tidak ada peserta aktif dengan email untuk dikirimi tiket." },
      { status: 409 }
    );
  }

  const tglMasuk = tamu.waktuCheckIn ? new Date(tamu.waktuCheckIn).toISOString().slice(0, 10) : "";
  const jamMasuk = tamu.waktuCheckIn
    ? new Date(tamu.waktuCheckIn).toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Asia/Jakarta",
      })
    : "";
  const dasarTiket = {
    kodeKunjungan: tamu.kodeKunjungan,
    tujuanKunjungan: tamu.tujuanKunjungan,
    gedungTujuan: tamu.gedungTujuan ?? "Belum ditentukan",
    karyawanDituju: tamu.karyawanDituju ?? "-",
    tanggalCheckIn: tglMasuk,
    jamCheckIn: jamMasuk,
  };

  // fire-and-forget: balas segera, kirim di latar (SMTP bisa lambat).
  void (async () => {
    for (const t of pesertaTiket) {
      try {
        const hasil = await kirimTiket([t.penerima], { ...dasarTiket, tiketToken: t.tiketToken });
        if (hasil.gagal.length > 0) console.warn("[tamu:kirim-ulang] gagal:", hasil.gagal);
      } catch (e) {
        console.warn("[tamu:kirim-ulang] error:", e);
      }
    }
  })();

  return NextResponse.json({
    ok: true,
    message: `Tiket sedang dikirim ulang ke ${pesertaTiket.length} email peserta.`,
    jumlah: pesertaTiket.length,
  });
}
