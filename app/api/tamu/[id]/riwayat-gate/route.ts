/**
 * GET /api/tamu/[id]/riwayat-gate — riwayat transisi gate per tamu (+ rombongan).
 *
 * Mengembalikan baris `RiwayatStatusTamu` urut waktu DESC, memakai relasi ke
 * AnggotaRombongan untuk nama anggota. Petugas (satpam) & admin sama-sama
 * boleh membaca. Admin departemen dibatasi ke tamu departemennya; super admin
 * & petugas melihat semua.
 */

import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { pastikanBerwenang, responsError } from "@/lib/auth-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
    request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const sesi = await pastikanBerwenang(request, ["PETUGAS", "KARYAWAN", "ADMIN"]);
        const id = Number(params.id);
        if (!Number.isInteger(id) || id <= 0) {
            return NextResponse.json(
                { ok: false, message: "id tamu tidak valid." },
                { status: 400 }
            );
        }

        // Scoping: admin departemen (KARYAWAN peran) hanya tamu departemennya.
        const tamu = await prisma.tamu.findUnique({
            where: { id },
            select: { id: true, departemen: true },
        });
        if (!tamu) {
            return NextResponse.json({ ok: false, message: "Tamu tidak ditemukan." }, { status: 404 });
        }
        if (
            sesi.peran === "KARYAWAN" &&
            sesi.departemen &&
            tamu.departemen !== sesi.departemen
        ) {
            return NextResponse.json(
                { ok: false, message: "Tidak berwenang membaca riwayat tamu ini." },
                { status: 403 }
            );
        }

        const daftar = await prisma.riwayatStatusTamu.findMany({
            where: { tamuId: id },
            orderBy: { waktu: "desc" },
            include: {
                anggota: { select: { id: true, nama: true } },
            },
        });

        return NextResponse.json({
            ok: true,
            data: daftar.map((r) => ({
                id: r.id,
                waktu: r.waktu,
                aksi: r.aksi,
                modeGate: r.modeGate,
                gedung: r.gedung,
                statusLama: r.statusLama,
                statusBaru: r.statusBaru,
                subPosisiLama: r.subPosisiLama,
                subPosisiBaru: r.subPosisiBaru,
                petugasId: r.petugasId,
                skorWajah: r.skorWajah,
                catatan: r.catatan,
                anggotaId: r.anggotaId,
                anggotaNama: r.anggota?.nama ?? null,
            })),
        });
    } catch (e) {
        return responsError(e);
    }
}
