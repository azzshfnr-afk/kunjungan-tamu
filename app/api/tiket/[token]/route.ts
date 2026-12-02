/**
 * GET /api/tiket/[token] — read-only: data tamu pemilik tiket.
 *
 * Dipakai di Step 2 dialog scan dashboard petugas untuk menampilkan kartu
 * konfirmasi (foto, nama, instansi, keperluan, karyawan tujuan, tanggal & jam)
 * SEBELUM verifikasi wajah. Tidak menyentuh status apa pun.
 */

import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { pastikanBerwenang, responsError } from "@/lib/auth-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
    request: Request,
    { params }: { params: Promise<{ token: string }> }
) {
    try {
        await pastikanBerwenang(request, ["PETUGAS", "ADMIN"]);
        const { token: tokenRaw } = await params;
        const token = tokenRaw?.trim();
        if (!token) {
            return NextResponse.json({ ok: false, message: "Token kosong." }, { status: 400 });
        }

        // 1) Ketua (Tamu) — lookup WAJIB by tiketToken yang discan.
        const tamu = await prisma.tamu.findUnique({
            where: { tiketToken: token },
            select: {
                id: true,
                namaTamu: true,
                asalInstansi: true,
                email: true,
                nik: true,
                noTelp: true,
                tujuanKunjungan: true,
                karyawanDituju: true,
                karyawanId: true,
                departemen: true,
                gedungTujuan: true,
                tanggalKunjungan: true,
                waktuCheckIn: true,
                waktuCheckOut: true,
                selfiePath: true,
                statusAkses: true,
                subPosisi: true,
                gedungTerakhir: true,
                tipeTamu: true,
                identitasTamu: {
                    select: {
                        wajah: {
                            where: { aktif: true },
                            orderBy: { createdAt: "desc" },
                            take: 1,
                            select: { fotoPath: true },
                        },
                    },
                },
            },
        });
        if (tamu) {
            return NextResponse.json({
                ok: true,
                data: {
                    jenis: "ketua" as const,
                    tamuId: tamu.id,
                    nama: tamu.namaTamu,
                    instansi: tamu.asalInstansi,
                    email: tamu.email,
                    nik: tamu.nik,
                    noTelp: tamu.noTelp,
                    tujuanKunjungan: tamu.tujuanKunjungan,
                    karyawanDituju: tamu.karyawanDituju,
                    karyawanId: tamu.karyawanId,
                    departemen: tamu.departemen,
                    gedungTujuan: tamu.gedungTujuan,
                    tanggalKunjungan: tamu.tanggalKunjungan,
                    waktuCheckIn: tamu.waktuCheckIn,
                    waktuCheckOut: tamu.waktuCheckOut,
                    // Foto WAJIB milik kunjungan yang tiketnya di-scan.
                    // Utamakan Tamu.selfiePath (per-baris kunjungan) daripada
                    // WajahTamu via IdentitasTamu — IdentitasTamu dibagi lintas
                    // kunjungan berdasarkan NIK, sehingga wajah "terbaru aktif"
                    // bisa dari kunjungan tamu yang berbeda (bug MASALAH 1).
                    fotoPath: tamu.selfiePath ?? tamu.identitasTamu?.wajah[0]?.fotoPath ?? null,
                    statusAkses: tamu.statusAkses,
                    subPosisi: tamu.subPosisi,
                    gedungTerakhir: tamu.gedungTerakhir,
                    tipeTamu: tamu.tipeTamu,
                },
            });
        }

        // 2) Anggota rombongan — lookup WAJIB by tiketToken anggota.
        const anggota = await prisma.anggotaRombongan.findUnique({
            where: { tiketToken: token },
            select: {
                id: true,
                nama: true,
                email: true,
                nik: true,
                noTelp: true,
                statusAkses: true,
                subPosisi: true,
                gedungTerakhir: true,
                selfiePath: true,
                identitasTamu: {
                    select: {
                        wajah: {
                            where: { aktif: true },
                            orderBy: { createdAt: "desc" },
                            take: 1,
                            select: { fotoPath: true },
                        },
                    },
                },
                tamu: {
                    select: {
                        id: true,
                        namaTamu: true,
                        asalInstansi: true,
                        tujuanKunjungan: true,
                        karyawanDituju: true,
                        karyawanId: true,
                        departemen: true,
                        gedungTujuan: true,
                        tanggalKunjungan: true,
                        waktuCheckIn: true,
                        waktuCheckOut: true,
                        tipeTamu: true,
                    },
                },
            },
        });
        if (anggota) {
            return NextResponse.json({
                ok: true,
                data: {
                    jenis: "anggota" as const,
                    anggotaId: anggota.id,
                    tamuId: anggota.tamu.id,
                    nama: anggota.nama,
                    namaKetua: anggota.tamu.namaTamu,
                    instansi: anggota.tamu.asalInstansi,
                    email: anggota.email,
                    nik: anggota.nik,
                    noTelp: anggota.noTelp,
                    tujuanKunjungan: anggota.tamu.tujuanKunjungan,
                    karyawanDituju: anggota.tamu.karyawanDituju,
                    karyawanId: anggota.tamu.karyawanId,
                    departemen: anggota.tamu.departemen,
                    gedungTujuan: anggota.tamu.gedungTujuan,
                    tanggalKunjungan: anggota.tamu.tanggalKunjungan,
                    waktuCheckIn: anggota.tamu.waktuCheckIn,
                    waktuCheckOut: anggota.tamu.waktuCheckOut,
                    // Foto milik ANGGOTA (bukan ketua). Utamakan AnggotaRombongan.selfiePath.
                    fotoPath: anggota.selfiePath ?? anggota.identitasTamu?.wajah[0]?.fotoPath ?? null,
                    statusAkses: anggota.statusAkses,
                    subPosisi: anggota.subPosisi,
                    gedungTerakhir: anggota.gedungTerakhir,
                    tipeTamu: anggota.tamu.tipeTamu,
                },
            });
        }

        return NextResponse.json(
            { ok: false, message: "Tiket tidak ditemukan." },
            { status: 404 }
        );
    } catch (e) {
        return responsError(e);
    }
}
