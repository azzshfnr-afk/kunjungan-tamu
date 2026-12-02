/**
 * POST /api/gate/scan — alur gate terpadu (Fase 3).
 *
 * Satu endpoint menggantikan gate verify + grant + verify-pending untuk alur
 * baru. Memakai modul murni `lib/gate-transisi.ts` untuk memutuskan transisi,
 * lalu melakukan update status + subPosisi + gedungTerakhir dalam SATU
 * transaksi Prisma bersama penulisan baris `RiwayatStatusTamu`.
 *
 * Endpoint lama (/verify, /verify-pending, /grant, /tap-nfc) sengaja DIBIARKAN
 * utuh. Dihapus setelah UI baru terbukti jalan (Fase 3+).
 *
 * Input (multipart/form-data):
 *   - modeGate: "UTAMA" | "AREA" | "LOBBY"
 *   - gedung:   nama gedung gate (wajib untuk AREA & LOBBY)
 *   - tiketToken: string (QR per orang)
 *   - wajah:    foto (file) — untuk verifikasi 1:1
 *   - aksiDipilih?: "CHECKIN" | "CHECKOUT" — niat petugas (header dua tombol).
 *                   Bila diisi, aksi hasil tentukanTransisi harus cocok; tak
 *                   cocok → tolak dengan pesan yang menyebut aksi yang sesuai.
 *
 * Rombongan: tiap anggota punya tiketToken sendiri (1 QR = 1 orang), sehingga
 * verifikasi tetap 1:1 — tidak ada margin antar-kandidat yang perlu diabaikan.
 */

import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
    verifikasiWajah,
    AiServiceError,
    type Berkas,
} from "@/lib/ai-client";
import { ambilGambarDariForm } from "@/lib/storage";
import { bentukTokenValid } from "@/lib/ticket";
import { pastikanBerwenang, responsError, TidakBerwenangError } from "@/lib/auth-guard";
import { cekJendelaTiket, ambilPesertaDariTiket } from "@/lib/gate-core";
import { bacaKonfig, menitDariJam } from "@/lib/konfigurasi";
import {
    tentukanTransisi,
    type ModeGate,
    type StatusMentah,
    type SubPosisi,
} from "@/lib/gate-transisi";
import type { AksiStatusTamu, StatusAkses } from "@prisma/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MODE_SAH = new Set<ModeGate>(["UTAMA", "AREA", "LOBBY"]);

/** Catat satu baris SCAN_DITOLAK ke riwayat (best-effort, tidak menggagalkan respons). */
async function catatDitolak(args: {
    tamuId: number;
    anggotaId: number | null;
    statusLama: StatusAkses | null;
    subPosisiLama: SubPosisi | null;
    modeGate: ModeGate;
    gedung: string | null;
    petugasId: string | null;
    skorWajah: number | null;
    alasan: string;
}) {
    try {
        await prisma.riwayatStatusTamu.create({
            data: {
                tamuId: args.tamuId,
                anggotaId: args.anggotaId,
                statusLama: args.statusLama,
                statusBaru: null,
                subPosisiLama: args.subPosisiLama,
                subPosisiBaru: null,
                aksi: "SCAN_DITOLAK",
                modeGate: args.modeGate,
                gedung: args.gedung,
                petugasId: args.petugasId,
                skorWajah: args.skorWajah,
                catatan: args.alasan,
            },
        });
    } catch (e) {
        console.error("[gate/scan] gagal menulis SCAN_DITOLAK:", e);
    }
}

export async function POST(request: Request) {
    let sesiPetugas;
    try {
        sesiPetugas = await pastikanBerwenang(request, ["PETUGAS", "ADMIN"]);
    } catch (e) {
        return responsError(e);
    }
    const petugasId = sesiPetugas?.nama ?? null;

    // ── 1. Baca masukan ──────────────────────────────────────────────────────
    let modeGate: ModeGate;
    let gedung: string | null;
    let tiketToken: string;
    let berkas: Berkas;
    let aksiDipilih: "CHECKIN" | "CHECKOUT" | null;
    let karyawanKonfirmasiId: string | null;
    try {
        const formData = await request.formData();

        const modeMentah = String(formData.get("modeGate") ?? "").toUpperCase();
        if (!MODE_SAH.has(modeMentah as ModeGate)) {
            return NextResponse.json(
                { ok: false, message: `modeGate "${modeMentah}" tidak dikenal.` },
                { status: 400 }
            );
        }
        modeGate = modeMentah as ModeGate;

        gedung = String(formData.get("gedung") ?? "").trim() || null;
        if ((modeGate === "AREA" || modeGate === "LOBBY") && !gedung) {
            return NextResponse.json(
                { ok: false, message: "Nama gedung gate wajib diisi untuk mode AREA/LOBBY." },
                { status: 400 }
            );
        }

        const tokenMentah = formData.get("tiketToken");
        if (!bentukTokenValid(tokenMentah)) {
            return NextResponse.json(
                { ok: false, message: "QR tiket tidak terbaca. Ulangi pemindaian QR." },
                { status: 400 }
            );
        }
        tiketToken = tokenMentah as string;

        const gambar = await ambilGambarDariForm(formData, "wajah");
        if (!gambar) {
            return NextResponse.json(
                { ok: false, message: "Foto wajah tidak ditemukan." },
                { status: 400 }
            );
        }
        berkas = gambar;

        const aksiMentah = String(formData.get("aksiDipilih") ?? "").toUpperCase();
        if (aksiMentah === "CHECKIN" || aksiMentah === "CHECKOUT") {
            aksiDipilih = aksiMentah;
        } else {
            aksiDipilih = null;
        }

        karyawanKonfirmasiId = String(formData.get("karyawanKonfirmasiId") ?? "").trim() || null;
    } catch (e) {
        if (e instanceof TidakBerwenangError) return responsError(e);
        return NextResponse.json({ ok: false, message: (e as Error).message }, { status: 400 });
    }

    // ── 2. Resolusi peserta ──────────────────────────────────────────────────
    const peserta = await ambilPesertaDariTiket(tiketToken);
    if (!peserta) {
        return NextResponse.json(
            { ok: false, kode: "TIKET_TIDAK_DIKENAL", message: "QR tiket tidak dikenali." },
            { status: 404 }
        );
    }

    // Ambil gedungTujuan + sub-posisi + gedungTerakhir dari baris Tamu/Anggota.
    const konteks = peserta.anggotaRombonganId
        ? await prisma.anggotaRombongan.findUnique({
              where: { id: peserta.anggotaRombonganId },
              select: {
                  statusAkses: true,
                  subPosisi: true,
                  gedungTerakhir: true,
                  tamu: { select: { gedungTujuan: true } },
              },
          })
        : await prisma.tamu.findUnique({
              where: { id: peserta.tamuId },
              select: {
                  statusAkses: true,
                  subPosisi: true,
                  gedungTerakhir: true,
                  gedungTujuan: true,
              },
          });
    if (!konteks) {
        return NextResponse.json(
            { ok: false, message: "Data tamu/anggota tidak ditemukan." },
            { status: 404 }
        );
    }
    const statusLama = konteks.statusAkses as StatusAkses;
    const subPosisiLama = (konteks.subPosisi ?? null) as SubPosisi | null;
    const gedungTerakhirLama = konteks.gedungTerakhir ?? null;
    const gedungTujuan =
        "gedungTujuan" in konteks
            ? konteks.gedungTujuan
            : konteks.tamu.gedungTujuan;

    // ── 3. Jendela waktu tiket ───────────────────────────────────────────────
    const jendela = cekJendelaTiket({
        tanggalKunjungan: peserta.tanggalKunjungan,
        waktuCheckOut: peserta.waktuCheckOut,
    });
    if (!jendela.ok) {
        await catatDitolak({
            tamuId: peserta.tamuId,
            anggotaId: peserta.anggotaRombonganId,
            statusLama,
            subPosisiLama,
            modeGate,
            gedung,
            petugasId,
            skorWajah: null,
            alasan: jendela.message,
        });
        return NextResponse.json(
            { ok: false, cocok: false, kode: jendela.kode, message: jendela.message },
            { status: jendela.status }
        );
    }

    // ── 4. Jam operasional (hanya untuk check-in, bukan check-out utama) ─────
    // Diputuskan dari modeGate + status; yang pasti check-out: UTAMA saat sudah
    // berada di kawasan/menunggu checkout utama.
    const kemungkinanCheckOutUtama =
        modeGate === "UTAMA" &&
        (statusLama === "DI_KAWASAN" ||
            statusLama === "MENUNGGU_CHECKOUT_UTAMA" ||
            statusLama === "DI_AREA_GEDUNG" ||
            statusLama === "DI_LOBBY" ||
            statusLama === "BERTEMU_KARYAWAN");
    if (!kemungkinanCheckOutUtama) {
        const [mulaiStr, selesaiStr] = await Promise.all([
            bacaKonfig("jam_operasional_mulai", ""),
            bacaKonfig("jam_operasional_selesai", ""),
        ]);
        const mMulai = menitDariJam(mulaiStr);
        const mSelesai = menitDariJam(selesaiStr);
        if (mMulai != null && mSelesai != null) {
            const jamJkt = new Date().toLocaleTimeString("en-GB", {
                hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Jakarta",
            });
            const mSekarang = menitDariJam(jamJkt) ?? 0;
            if (mSekarang < mMulai || mSekarang > mSelesai) {
                const alasan = `Di luar jam operasional check-in (${mulaiStr}–${selesaiStr} WIB).`;
                await catatDitolak({
                    tamuId: peserta.tamuId,
                    anggotaId: peserta.anggotaRombonganId,
                    statusLama,
                    subPosisiLama,
                    modeGate,
                    gedung,
                    petugasId,
                    skorWajah: null,
                    alasan,
                });
                return NextResponse.json(
                    { ok: false, cocok: false, kode: "DILUAR_JAM_OPERASIONAL", message: alasan },
                    { status: 409 }
                );
            }
        }
    }

    // ── 5. Verifikasi wajah 1:1 terhadap identitas pemilik token ─────────────
    if (!peserta.kandidat) {
        const alasan = "Peserta ini belum punya data wajah terdaftar. Hubungi petugas.";
        await catatDitolak({
            tamuId: peserta.tamuId,
            anggotaId: peserta.anggotaRombonganId,
            statusLama,
            subPosisiLama,
            modeGate,
            gedung,
            petugasId,
            skorWajah: null,
            alasan,
        });
        return NextResponse.json(
            { ok: false, cocok: false, kode: "BELUM_ENROLL", message: alasan },
            { status: 409 }
        );
    }

    let skorWajah: number | null = null;
    try {
        // Verifikasi 1:1 (rombongan: tiap anggota punya tiketToken sendiri,
        // jadi tidak ada margin antar-kandidat yang perlu diabaikan).
        const hasil = await verifikasiWajah({
            berkas,
            embeddingB64: peserta.kandidat.embeddingB64,
        });
        skorWajah = hasil.skor;
        if (!hasil.cocok) {
            const alasan = hasil.alasan ?? "Wajah tidak cocok dengan tiket.";
            await catatDitolak({
                tamuId: peserta.tamuId,
                anggotaId: peserta.anggotaRombonganId,
                statusLama,
                subPosisiLama,
                modeGate,
                gedung,
                petugasId,
                skorWajah,
                alasan,
            });
            return NextResponse.json(
                {
                    ok: false,
                    cocok: false,
                    kode: "WAJAH_TIDAK_COCOK",
                    message: alasan,
                    skor: skorWajah,
                    ambang: hasil.ambang,
                },
                { status: 409 }
            );
        }
    } catch (e) {
        if (e instanceof AiServiceError) {
            const alasan = "Layanan verifikasi wajah tidak tersedia. Coba lagi.";
            await catatDitolak({
                tamuId: peserta.tamuId,
                anggotaId: peserta.anggotaRombonganId,
                statusLama,
                subPosisiLama,
                modeGate,
                gedung,
                petugasId,
                skorWajah: null,
                alasan,
            });
            return NextResponse.json(
                { ok: false, kode: "AI_TIDAK_TERSEDIA", message: alasan },
                { status: 503 }
            );
        }
        throw e;
    }

    // ── 6. Tentukan transisi ─────────────────────────────────────────────────
    const transisi = tentukanTransisi({
        modeGate,
        gedungGate: gedung,
        status: statusLama as StatusMentah,
        subPosisi: subPosisiLama,
        gedungTerakhir: gedungTerakhirLama,
        gedungTujuan: gedungTujuan ?? null,
    });
    if (!transisi.ok) {
        await catatDitolak({
            tamuId: peserta.tamuId,
            anggotaId: peserta.anggotaRombonganId,
            statusLama,
            subPosisiLama,
            modeGate,
            gedung,
            petugasId,
            skorWajah,
            alasan: transisi.alasan,
        });
        return NextResponse.json(
            { ok: false, kode: "TRANSISI_TIDAK_SAH", message: transisi.alasan },
            { status: 409 }
        );
    }

    // ── 6b. Validasi niat petugas (tombol Check-in biru vs Check-out oranye). ──
    // Aksi yang diturunkan harus cocok: CHECKIN_* → "CHECKIN", CHECKOUT_* → "CHECKOUT".
    if (aksiDipilih) {
        const kategori: "CHECKIN" | "CHECKOUT" = transisi.aksi.startsWith("CHECKIN_")
            ? "CHECKIN"
            : "CHECKOUT";
        if (kategori !== aksiDipilih) {
            const butuh = kategori === "CHECKIN" ? "CHECKIN" : "CHECKOUT";
            const alasan = `Aksi tidak sesuai. Status tamu saat ini memerlukan ${butuh}.`;
            await catatDitolak({
                tamuId: peserta.tamuId,
                anggotaId: peserta.anggotaRombonganId,
                statusLama,
                subPosisiLama,
                modeGate,
                gedung,
                petugasId,
                skorWajah,
                alasan,
            });
            return NextResponse.json(
                { ok: false, kode: "AKSI_TIDAK_SESUAI", message: alasan },
                { status: 409 }
            );
        }
    }

    // ── 6c. Resolusi karyawan konfirmasi (khusus Gate Utama — penanggung jawab). ──
    let karyawanKonfirmasiNama: string | null = null;
    if (karyawanKonfirmasiId && modeGate === "UTAMA" && transisi.aksi === "CHECKIN_UTAMA") {
        const n = Number(karyawanKonfirmasiId);
        if (Number.isFinite(n) && n > 0) {
            const k = await prisma.karyawan.findUnique({
                where: { id: n },
                select: { nama: true, aktif: true },
            });
            if (k && k.aktif) karyawanKonfirmasiNama = k.nama;
        }
    }
    const catatanRiwayat =
        karyawanKonfirmasiNama && karyawanKonfirmasiId
            ? `Dikonfirmasi: PKC-${karyawanKonfirmasiId} ${karyawanKonfirmasiNama}`
            : null;

    // ── 7. Transaksi: update status + subPosisi + gedungTerakhir + riwayat ───
    // Aktualisasi waktu check-in/out per aksi Gate Utama (kolom sudah ada di
    // schema: aktualCheckIn / aktualCheckOut). aktualCheckIn ditulis di baris
    // Tamu induk (dipakai kolom tabel satpam) bahkan ketika anggota yang scan.
    const sekarang = new Date();
    const dataUpdate: Record<string, unknown> = {
        statusAkses: transisi.statusBaru as StatusAkses,
        subPosisi: transisi.subPosisiBaru as SubPosisi | null,
        gedungTerakhir: transisi.gedungTerakhirBaru,
    };
    const dataUpdateTamuWaktu: Record<string, unknown> = {};
    if (transisi.aksi === "CHECKIN_UTAMA") dataUpdateTamuWaktu.aktualCheckIn = sekarang;
    if (transisi.aksi === "CHECKOUT_UTAMA") dataUpdateTamuWaktu.aktualCheckOut = sekarang;
    // Simpan penanggung jawab (karyawan dituju terkonfirmasi) ke baris Tamu
    // saat Gate Utama CHECKIN. Untuk anggota, kolom ini milik Tamu induk, tak
    // ditulis ke baris anggota.
    try {
        await prisma.$transaction(async (tx) => {
            // Audit eksplisit: pastikan tamuId yang diupdate = tamuId di riwayat.
            console.log(
                `[gate/scan] transaksi tamuId=${peserta.tamuId} anggotaId=${peserta.anggotaRombonganId ?? "null"} aksi=${transisi.aksi} statusLama=${statusLama} statusBaru=${transisi.statusBaru}`
            );

            if (peserta.anggotaRombonganId) {
                await tx.anggotaRombongan.update({
                    where: { id: peserta.anggotaRombonganId },
                    data: dataUpdate,
                });
                // Baris Tamu induk tetap diupdate untuk aktualCheckIn/Out +
                // konfirmasi karyawan bila ada (satu baris aktualisasi per
                // kunjungan — anggota yang pertama scan di Gate Utama menandai
                // kunjungan rombongan).
                const dataIndukTambahan: Record<string, unknown> = { ...dataUpdateTamuWaktu };
                if (karyawanKonfirmasiNama && karyawanKonfirmasiId) {
                    dataIndukTambahan.karyawanDituju = karyawanKonfirmasiNama;
                    dataIndukTambahan.karyawanId = karyawanKonfirmasiId;
                }
                if (Object.keys(dataIndukTambahan).length > 0) {
                    await tx.tamu.update({
                        where: { id: peserta.tamuId },
                        data: dataIndukTambahan,
                    });
                }
            } else {
                const dataUpdateTamu = { ...dataUpdate, ...dataUpdateTamuWaktu };
                if (karyawanKonfirmasiNama && karyawanKonfirmasiId) {
                    dataUpdateTamu.karyawanDituju = karyawanKonfirmasiNama;
                    dataUpdateTamu.karyawanId = karyawanKonfirmasiId;
                }
                await tx.tamu.update({
                    where: { id: peserta.tamuId },
                    data: dataUpdateTamu,
                });
            }
            await tx.riwayatStatusTamu.create({
                data: {
                    tamuId: peserta.tamuId,
                    anggotaId: peserta.anggotaRombonganId,
                    statusLama,
                    statusBaru: transisi.statusBaru as StatusAkses,
                    subPosisiLama,
                    subPosisiBaru: transisi.subPosisiBaru as SubPosisi | null,
                    aksi: transisi.aksi as AksiStatusTamu,
                    modeGate,
                    gedung,
                    petugasId,
                    skorWajah,
                    catatan: catatanRiwayat,
                },
            });
        });
    } catch (e) {
        console.error("[gate/scan] gagal transaksi update:", e);
        return NextResponse.json(
            { ok: false, message: "Gagal menyimpan transisi. Coba lagi." },
            { status: 500 }
        );
    }

    return NextResponse.json({
        ok: true,
        aksi: transisi.aksi,
        statusBaru: transisi.statusBaru,
        subPosisiBaru: transisi.subPosisiBaru,
        gedungTerakhirBaru: transisi.gedungTerakhirBaru,
        skor: skorWajah,
    });
}
