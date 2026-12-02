/**
 * Pelabelan status tamu untuk UI — satu sumber kebenaran.
 *
 * Memetakan status kanonik baru (MENUNGGU_CHECKIN, DI_AREA_TUJUAN, dst.) DAN
 * nilai lama (DISETUJUI, DI_AREA_GEDUNG, DI_LOBBY, BERTEMU_KARYAWAN) ke label
 * bahasa Indonesia + kelas warna badge. Normalisasi dilakukan lewat
 * `normalkanStatus` dari lib/gate-transisi.ts supaya baris lama dan baris baru
 * ditampilkan sebagai satu konsep yang sama.
 *
 * Dipakai di dashboard satpam, dan nanti akan dipakai ulang di dashboard admin
 * departemen & super admin (Fase 4).
 */

import { normalkanStatus, type StatusMentah, type SubPosisi } from "@/lib/gate-transisi";

export type Nada =
    | "menunggu"
    | "info"
    | "sukses"
    | "selesai"
    | "tolak"
    | "batal"
    | "netral";

export type LabelStatus = {
    /** Teks pendek untuk ditampilkan di badge/kolom. */
    teks: string;
    /** Kelas Tailwind untuk badge (bg+text+ring). */
    kelas: string;
    /** Nada semantik (bisa dipakai untuk warna baris dsb.). */
    nada: Nada;
};

const PETA_KELAS: Record<Nada, string> = {
    menunggu: "bg-yellow-100 text-yellow-800 ring-yellow-300",
    info: "bg-blue-100 text-blue-800 ring-blue-300",
    sukses: "bg-green-100 text-green-800 ring-green-300",
    selesai: "bg-slate-200 text-slate-700 ring-slate-300",
    tolak: "bg-red-100 text-red-800 ring-red-300",
    batal: "bg-gray-100 text-gray-600 ring-gray-300",
    netral: "bg-slate-100 text-slate-600 ring-slate-300",
};

/**
 * Terjemahkan status mentah (campuran enum lama & baru) menjadi label siap-tampil.
 *
 * @param statusMentah  nilai `statusAkses` dari DB (lama atau kanonik baru).
 * @param subPosisi     `subPosisi` dari DB (DI_AREA / DI_RUANGAN / null).
 * @param gedungTerakhir  nama gedung tempat tamu check-in area/lobby terakhir.
 */
export function labelStatusTamu(
    statusMentah: string | null | undefined,
    subPosisi?: SubPosisi | string | null,
    gedungTerakhir?: string | null
): LabelStatus {
    if (!statusMentah) {
        return { teks: "-", kelas: PETA_KELAS.netral, nada: "netral" };
    }

    // Normalisasi dulu — status lama (DISETUJUI, DI_AREA_GEDUNG, DI_LOBBY,
    // BERTEMU_KARYAWAN) dijadikan kanonik baru dengan subPosisi tersirat.
    const { status, subPosisi: subNorm } = normalkanStatus(
        statusMentah as StatusMentah,
        (subPosisi ?? null) as SubPosisi | null
    );
    const gedung = (gedungTerakhir ?? "").trim();

    switch (status) {
        case "MENUNGGU_PERSETUJUAN":
            return { teks: "Menunggu persetujuan", kelas: PETA_KELAS.menunggu, nada: "menunggu" };
        case "MENUNGGU_CHECKIN":
            return { teks: "Menunggu check-in", kelas: PETA_KELAS.menunggu, nada: "menunggu" };
        case "DI_KAWASAN":
            return { teks: "Di dalam kawasan", kelas: PETA_KELAS.info, nada: "info" };
        case "DI_AREA_TUJUAN": {
            if (subNorm === "DI_RUANGAN") {
                return {
                    teks: gedung ? `Di ruangan, ${gedung}` : "Di ruangan",
                    kelas: PETA_KELAS.sukses,
                    nada: "sukses",
                };
            }
            // Default DI_AREA (termasuk subPosisi null → tafsir area gedung).
            return {
                teks: gedung ? `Di area ${gedung}` : "Di area gedung",
                kelas: PETA_KELAS.sukses,
                nada: "sukses",
            };
        }
        case "MENUNGGU_CHECKOUT_UTAMA":
            return {
                teks: "Menunggu check-out gate utama",
                kelas: PETA_KELAS.menunggu,
                nada: "menunggu",
            };
        case "SELESAI":
            return { teks: "Selesai", kelas: PETA_KELAS.selesai, nada: "selesai" };
        case "DITOLAK":
            return { teks: "Ditolak", kelas: PETA_KELAS.tolak, nada: "tolak" };
        case "DIBATALKAN":
            return { teks: "Dibatalkan", kelas: PETA_KELAS.batal, nada: "batal" };
        default:
            return { teks: String(status), kelas: PETA_KELAS.netral, nada: "netral" };
    }
}
