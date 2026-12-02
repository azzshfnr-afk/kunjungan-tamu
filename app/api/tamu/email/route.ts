/**
 * PATCH /api/tamu/email — ubah email seorang peserta (self-service).
 *
 * INTEGRITAS: update in-place pada baris Tamu / AnggotaRombongan yang sama
 * (tidak membuat record baru). Regenerate tiketToken juga menulis balik ke
 * `id` yang sama agar `tamuId` tetap. NIK tidak diubah di sini, jadi tak ada
 * risiko record duplikat ber-NIK sama.
 *
 *   { kunjunganId, anggotaId?: number|null, emailBaru }
 *     anggotaId null/absen  → ketua (Tamu.email)
 *     anggotaId <id>        → anggota rombongan tsb
 *
 * Kebijakan keamanan (disetujui): self-service dari halaman cek-kunjungan.
 * Setelah email diubah, QR tiket HANYA dikirim ke email BARU (bukan ke alamat
 * lama), dibatasi laju per IP, dan perubahan dicatat ke LogTracking untuk audit.
 * Tiket hanya dikirim bila kunjungan sudah disetujui; bila masih menunggu,
 * email tetap diperbarui dan tiket menyusul saat disetujui.
 */

import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { buatTiketToken } from "@/lib/ticket";
import { kirimTiket } from "@/lib/email-tiket";
import { ipPemanggil, lewatiBatasLaju } from "@/lib/auth-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATUS_AKTIF = new Set([
  "DISETUJUI",
  "DI_KAWASAN",
  "DI_AREA_GEDUNG",
  "DI_LOBBY",
  "BERTEMU_KARYAWAN",
  "SELESAI",
]);

export async function PATCH(request: Request) {
  // 3 perubahan per 15 menit per IP — perubahan email lebih sensitif daripada
  // kirim ulang, jadi dibatasi lebih ketat.
  if (!lewatiBatasLaju(`ubah-email:${ipPemanggil(request)}`, 3, 15 * 60_000)) {
    return NextResponse.json(
      { ok: false, message: "Terlalu banyak perubahan email. Mohon tunggu beberapa menit." },
      { status: 429 }
    );
  }

  let kunjunganId: number;
  let anggotaId: number | null;
  let emailBaru: string;
  try {
    const body = await request.json();
    kunjunganId = Number((body as { kunjunganId?: unknown }).kunjunganId);
    const aRaw = (body as { anggotaId?: unknown }).anggotaId;
    anggotaId = aRaw == null || aRaw === "" ? null : Number(aRaw);
    emailBaru = String((body as { emailBaru?: unknown }).emailBaru ?? "").trim().toLowerCase();
  } catch {
    return NextResponse.json({ ok: false, message: "Format permintaan tidak dikenali." }, { status: 400 });
  }

  if (!Number.isFinite(kunjunganId)) {
    return NextResponse.json({ ok: false, message: "kunjunganId wajib diisi." }, { status: 400 });
  }
  if (anggotaId !== null && !Number.isFinite(anggotaId)) {
    return NextResponse.json({ ok: false, message: "anggotaId tidak valid." }, { status: 400 });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailBaru)) {
    return NextResponse.json({ ok: false, message: "Email baru tidak valid." }, { status: 400 });
  }

  const tamu = await prisma.tamu.findUnique({
    where: { id: kunjunganId },
    select: {
      id: true,
      namaTamu: true,
      statusAkses: true,
      tiketToken: true,
      kodeKunjungan: true,
      tujuanKunjungan: true,
      gedungTujuan: true,
      karyawanDituju: true,
      waktuCheckIn: true,
      anggotaRombongan: { select: { id: true, nama: true, statusAkses: true, tiketToken: true } },
    },
  });
  if (!tamu) {
    return NextResponse.json({ ok: false, message: "Data kunjungan tidak ditemukan." }, { status: 404 });
  }

  // Tentukan peserta target + perbarui emailnya.
  let namaPeserta: string;
  let statusPeserta: string;
  let token: string | null;

  if (anggotaId === null) {
    namaPeserta = tamu.namaTamu;
    statusPeserta = tamu.statusAkses;
    token = tamu.tiketToken;
    await prisma.tamu.update({ where: { id: tamu.id }, data: { email: emailBaru } });
  } else {
    const anggota = tamu.anggotaRombongan.find((a) => a.id === anggotaId);
    if (!anggota) {
      return NextResponse.json(
        { ok: false, message: "Anggota tidak ditemukan pada kunjungan ini." },
        { status: 404 }
      );
    }
    namaPeserta = anggota.nama;
    statusPeserta = anggota.statusAkses;
    token = anggota.tiketToken;
    await prisma.anggotaRombongan.update({ where: { id: anggota.id }, data: { email: emailBaru } });
  }

  // Audit: catat perubahan email (tanpa menyimpan email di LogTracking).
  await prisma.logTracking
    .create({
      data: {
        tamuId: tamu.id,
        anggotaRombonganId: anggotaId,
        lokasiTap: "Ubah email peserta",
        jenisTap: "SYSTEM / EMAIL",
        kartuNfcId: null,
      },
    })
    .catch((e) => console.warn("[tamu:ubah-email] gagal menulis log:", e));

  // Bila kunjungan belum disetujui, cukup perbarui email; tiket menyusul nanti.
  if (!tamu.kodeKunjungan || !STATUS_AKTIF.has(statusPeserta)) {
    return NextResponse.json({
      ok: true,
      message: "Email diperbarui. Tiket akan dikirim ke email baru setelah kunjungan disetujui.",
      tiketDikirim: false,
    });
  }

  // Pastikan peserta punya token, lalu kirim QR HANYA ke email baru.
  if (!token) {
    token = buatTiketToken();
    if (anggotaId === null) {
      await prisma.tamu.update({ where: { id: tamu.id }, data: { tiketToken: token } });
    } else {
      await prisma.anggotaRombongan.update({ where: { id: anggotaId }, data: { tiketToken: token } });
    }
  }

  const tglMasuk = tamu.waktuCheckIn ? new Date(tamu.waktuCheckIn).toISOString().slice(0, 10) : "";
  const jamMasuk = tamu.waktuCheckIn
    ? new Date(tamu.waktuCheckIn).toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Asia/Jakarta",
      })
    : "";

  const tokenFinal = token;
  void kirimTiket([{ email: emailBaru, nama: namaPeserta }], {
    kodeKunjungan: tamu.kodeKunjungan,
    tiketToken: tokenFinal,
    tujuanKunjungan: tamu.tujuanKunjungan,
    gedungTujuan: tamu.gedungTujuan ?? "Belum ditentukan",
    karyawanDituju: tamu.karyawanDituju ?? "-",
    tanggalCheckIn: tglMasuk,
    jamCheckIn: jamMasuk,
  })
    .then((hasil) => {
      if (hasil.gagal.length > 0) console.warn("[tamu:ubah-email] email gagal:", hasil.gagal);
    })
    .catch((e) => console.warn("[tamu:ubah-email] error:", e));

  return NextResponse.json({
    ok: true,
    message: `Email diperbarui. Tiket baru sedang dikirim ke ${emailBaru}.`,
    tiketDikirim: true,
  });
}
