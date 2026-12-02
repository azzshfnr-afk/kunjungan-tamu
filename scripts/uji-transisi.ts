/**
 * Uji modul murni lib/gate-transisi.ts — tanpa DB.
 * Jalankan: `npx tsx scripts/uji-transisi.ts`
 * Keluar dengan kode non-nol bila ada kasus gagal.
 */

import { tentukanTransisi, type InputTransisi, type HasilTransisi } from "../lib/gate-transisi";

type Harapan =
    | { ok: true; aksi: string; statusBaru: string; subPosisiBaru: string | null; gedungTerakhirBaru: string | null }
    | { ok: false; alasanMengandung: string };

type Kasus = { nama: string; inp: InputTransisi; harap: Harapan };

const kasus: Kasus[] = [
    // ── TABEL TRANSISI UTAMA ───────────────────────────────────────────────
    {
        nama: "UTAMA + MENUNGGU_CHECKIN → CHECKIN_UTAMA → DI_KAWASAN",
        inp: { modeGate: "UTAMA", status: "MENUNGGU_CHECKIN" },
        harap: {
            ok: true, aksi: "CHECKIN_UTAMA", statusBaru: "DI_KAWASAN",
            subPosisiBaru: null, gedungTerakhirBaru: null,
        },
    },
    {
        nama: "UTAMA + DI_KAWASAN → CHECKOUT_UTAMA → SELESAI (pulang langsung)",
        inp: { modeGate: "UTAMA", status: "DI_KAWASAN" },
        harap: {
            ok: true, aksi: "CHECKOUT_UTAMA", statusBaru: "SELESAI",
            subPosisiBaru: null, gedungTerakhirBaru: null,
        },
    },
    {
        nama: "UTAMA + MENUNGGU_CHECKOUT_UTAMA → CHECKOUT_UTAMA → SELESAI",
        inp: { modeGate: "UTAMA", status: "MENUNGGU_CHECKOUT_UTAMA" },
        harap: {
            ok: true, aksi: "CHECKOUT_UTAMA", statusBaru: "SELESAI",
            subPosisiBaru: null, gedungTerakhirBaru: null,
        },
    },
    {
        nama: "AREA(Diklat) + DI_KAWASAN → CHECKIN_AREA → DI_AREA_TUJUAN/DI_AREA",
        inp: { modeGate: "AREA", gedungGate: "Gedung Diklat", status: "DI_KAWASAN", gedungTujuan: "Gedung Diklat" },
        harap: {
            ok: true, aksi: "CHECKIN_AREA", statusBaru: "DI_AREA_TUJUAN",
            subPosisiBaru: "DI_AREA", gedungTerakhirBaru: "Gedung Diklat",
        },
    },
    {
        nama: "AREA(X) + DI_AREA_TUJUAN/DI_AREA di X → CHECKOUT_AREA → MENUNGGU_CHECKOUT_UTAMA",
        inp: {
            modeGate: "AREA", gedungGate: "Gedung A", status: "DI_AREA_TUJUAN",
            subPosisi: "DI_AREA", gedungTerakhir: "Gedung A", gedungTujuan: "Gedung A",
        },
        harap: {
            ok: true, aksi: "CHECKOUT_AREA", statusBaru: "MENUNGGU_CHECKOUT_UTAMA",
            subPosisiBaru: null, gedungTerakhirBaru: "Gedung A",
        },
    },
    {
        nama: "LOBBY(X) + DI_AREA_TUJUAN/DI_AREA di X → CHECKIN_LOBBY → DI_AREA_TUJUAN/DI_RUANGAN",
        inp: {
            modeGate: "LOBBY", gedungGate: "Gedung B", status: "DI_AREA_TUJUAN",
            subPosisi: "DI_AREA", gedungTerakhir: "Gedung B",
        },
        harap: {
            ok: true, aksi: "CHECKIN_LOBBY", statusBaru: "DI_AREA_TUJUAN",
            subPosisiBaru: "DI_RUANGAN", gedungTerakhirBaru: "Gedung B",
        },
    },
    {
        nama: "LOBBY(X) + DI_AREA_TUJUAN/DI_RUANGAN di X → CHECKOUT_LOBBY → MENUNGGU_CHECKOUT_UTAMA",
        inp: {
            modeGate: "LOBBY", gedungGate: "Gedung B", status: "DI_AREA_TUJUAN",
            subPosisi: "DI_RUANGAN", gedungTerakhir: "Gedung B",
        },
        harap: {
            ok: true, aksi: "CHECKOUT_LOBBY", statusBaru: "MENUNGGU_CHECKOUT_UTAMA",
            subPosisiBaru: null, gedungTerakhirBaru: "Gedung B",
        },
    },

    // ── NORMALISASI STATUS LAMA ─────────────────────────────────────────────
    {
        nama: "Normalisasi: DISETUJUI (lama) + UTAMA → CHECKIN_UTAMA",
        inp: { modeGate: "UTAMA", status: "DISETUJUI" },
        harap: {
            ok: true, aksi: "CHECKIN_UTAMA", statusBaru: "DI_KAWASAN",
            subPosisiBaru: null, gedungTerakhirBaru: null,
        },
    },
    {
        nama: "Normalisasi: DI_AREA_GEDUNG (lama) + LOBBY(X) → CHECKIN_LOBBY",
        inp: {
            modeGate: "LOBBY", gedungGate: "Gedung C", status: "DI_AREA_GEDUNG",
            gedungTerakhir: "Gedung C",
        },
        harap: {
            ok: true, aksi: "CHECKIN_LOBBY", statusBaru: "DI_AREA_TUJUAN",
            subPosisiBaru: "DI_RUANGAN", gedungTerakhirBaru: "Gedung C",
        },
    },
    {
        nama: "Normalisasi: BERTEMU_KARYAWAN (lama) + LOBBY(X) → CHECKOUT_LOBBY",
        inp: {
            modeGate: "LOBBY", gedungGate: "Gedung D", status: "BERTEMU_KARYAWAN",
            gedungTerakhir: "Gedung D",
        },
        harap: {
            ok: true, aksi: "CHECKOUT_LOBBY", statusBaru: "MENUNGGU_CHECKOUT_UTAMA",
            subPosisiBaru: null, gedungTerakhirBaru: "Gedung D",
        },
    },

    // ── KASUS TOLAK (minimal 5) ────────────────────────────────────────────
    {
        nama: "TOLAK: AREA gedung salah (tujuan Diklat, gate Produksi)",
        inp: {
            modeGate: "AREA", gedungGate: "Gedung Produksi", status: "DI_KAWASAN",
            gedungTujuan: "Gedung Diklat",
        },
        harap: { ok: false, alasanMengandung: "bertujuan ke Gedung Diklat" },
    },
    {
        nama: "TOLAK: AREA tapi belum check-in utama (MENUNGGU_CHECKIN)",
        inp: { modeGate: "AREA", gedungGate: "Gedung A", status: "MENUNGGU_CHECKIN" },
        harap: { ok: false, alasanMengandung: "belum check-in di gate utama" },
    },
    {
        nama: "TOLAK: Scan ganda UTAMA (sudah SELESAI)",
        inp: { modeGate: "UTAMA", status: "SELESAI" },
        harap: { ok: false, alasanMengandung: "sudah selesai" },
    },
    {
        nama: "TOLAK: UTAMA tapi tamu masih di dalam gedung (DI_AREA_TUJUAN)",
        inp: {
            modeGate: "UTAMA", status: "DI_AREA_TUJUAN",
            subPosisi: "DI_AREA", gedungTerakhir: "Gedung A",
        },
        harap: { ok: false, alasanMengandung: "masih berada di dalam gedung" },
    },
    {
        nama: "TOLAK: LOBBY tapi belum check-in area (masih DI_KAWASAN)",
        inp: { modeGate: "LOBBY", gedungGate: "Gedung A", status: "DI_KAWASAN" },
        harap: { ok: false, alasanMengandung: "belum check-in di gate area" },
    },
    {
        nama: "TOLAK: Reservasi belum disetujui (MENUNGGU_PERSETUJUAN)",
        inp: { modeGate: "UTAMA", status: "MENUNGGU_PERSETUJUAN" },
        harap: { ok: false, alasanMengandung: "belum disetujui" },
    },
    {
        nama: "TOLAK: AREA gedung berbeda dengan gedungTerakhir saat check-out area",
        inp: {
            modeGate: "AREA", gedungGate: "Gedung B", status: "DI_AREA_TUJUAN",
            subPosisi: "DI_AREA", gedungTerakhir: "Gedung A",
        },
        harap: { ok: false, alasanMengandung: "berada di Gedung A" },
    },
    {
        nama: "TOLAK: AREA tanpa gedungGate",
        inp: { modeGate: "AREA", gedungGate: "", status: "DI_KAWASAN" },
        harap: { ok: false, alasanMengandung: "gedung gate wajib diisi" },
    },
    {
        nama: "TOLAK: DIBATALKAN",
        inp: { modeGate: "UTAMA", status: "DIBATALKAN" },
        harap: { ok: false, alasanMengandung: "dibatalkan" },
    },
];

function cocok(h: HasilTransisi, w: Harapan): string | null {
    if (w.ok) {
        if (!h.ok) return `diharap ok, dapat alasan: ${h.alasan}`;
        if (h.aksi !== w.aksi) return `aksi: diharap ${w.aksi}, dapat ${h.aksi}`;
        if (h.statusBaru !== w.statusBaru)
            return `statusBaru: diharap ${w.statusBaru}, dapat ${h.statusBaru}`;
        if (h.subPosisiBaru !== w.subPosisiBaru)
            return `subPosisiBaru: diharap ${w.subPosisiBaru}, dapat ${h.subPosisiBaru}`;
        if (h.gedungTerakhirBaru !== w.gedungTerakhirBaru)
            return `gedungTerakhirBaru: diharap ${w.gedungTerakhirBaru}, dapat ${h.gedungTerakhirBaru}`;
        return null;
    }
    if (h.ok) return `diharap tolak, malah ok (aksi ${h.aksi})`;
    if (!h.alasan.toLowerCase().includes(w.alasanMengandung.toLowerCase()))
        return `alasan "${h.alasan}" tidak memuat "${w.alasanMengandung}"`;
    return null;
}

let lulus = 0;
let gagal = 0;
for (const k of kasus) {
    const h = tentukanTransisi(k.inp);
    const err = cocok(h, k.harap);
    if (err === null) {
        lulus++;
        console.log(`✓ ${k.nama}`);
    } else {
        gagal++;
        console.error(`✗ ${k.nama}\n    ${err}`);
    }
}

console.log(`\nHasil: ${lulus} lulus, ${gagal} gagal, total ${kasus.length}.`);
if (gagal > 0) process.exit(1);
