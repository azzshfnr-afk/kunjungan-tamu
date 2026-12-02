/**
 * Modul murni mesin transisi gate terpadu.
 *
 * TIDAK mengakses DB / Prisma. Satu-satunya tempat yang memutuskan status
 * tamu berikutnya setelah sebuah scan di gate. Ini pengganti TRANSISI lama
 * di lib/gate-core.ts yang memakai lima titik (GATE_UTAMA/GATE_AREA/
 * GATE_LOBBY/CHECK_IN/CHECK_OUT) dan tidak mengenal sub-posisi/gedung.
 *
 * Alur baru:
 *   MENUNGGU_PERSETUJUAN → MENUNGGU_CHECKIN → DI_KAWASAN → DI_AREA_TUJUAN
 *     (subPosisi DI_AREA → DI_RUANGAN) → MENUNGGU_CHECKOUT_UTAMA → SELESAI
 *
 * Status LAMA dari DB dinormalkan dulu ke kanonik baru:
 *   DISETUJUI            → MENUNGGU_CHECKIN
 *   DI_AREA_GEDUNG       → DI_AREA_TUJUAN + subPosisi DI_AREA
 *   DI_LOBBY             → DI_AREA_TUJUAN + subPosisi DI_RUANGAN
 *   BERTEMU_KARYAWAN     → DI_AREA_TUJUAN + subPosisi DI_RUANGAN
 *
 * Sisanya (MENUNGGU_PERSETUJUAN, DI_KAWASAN, SELESAI, DITOLAK, DIBATALKAN,
 * dan nilai baru) dipakai apa adanya.
 */

export type ModeGate = "UTAMA" | "AREA" | "LOBBY";

export type SubPosisi = "DI_AREA" | "DI_RUANGAN";

/** Kanonik — hanya nilai yang relevan untuk alur gate terpadu. */
export type StatusKanonik =
    | "MENUNGGU_PERSETUJUAN"
    | "MENUNGGU_CHECKIN"
    | "DI_KAWASAN"
    | "DI_AREA_TUJUAN"
    | "MENUNGGU_CHECKOUT_UTAMA"
    | "SELESAI"
    | "DITOLAK"
    | "DIBATALKAN";

/** Status mentah seperti tersimpan di DB (campuran enum lama & baru). */
export type StatusMentah =
    | StatusKanonik
    | "DISETUJUI"
    | "DI_AREA_GEDUNG"
    | "DI_LOBBY"
    | "BERTEMU_KARYAWAN";

export type AksiGate =
    | "CHECKIN_UTAMA"
    | "CHECKOUT_UTAMA"
    | "CHECKIN_AREA"
    | "CHECKOUT_AREA"
    | "CHECKIN_LOBBY"
    | "CHECKOUT_LOBBY";

export type InputTransisi = {
    modeGate: ModeGate;
    /** Nama gedung gate (wajib untuk AREA & LOBBY; diabaikan untuk UTAMA). */
    gedungGate?: string | null;
    status: StatusMentah;
    subPosisi?: SubPosisi | null;
    gedungTerakhir?: string | null;
    /** Gedung tujuan tamu (dari Tamu.gedungTujuan). */
    gedungTujuan?: string | null;
};

export type HasilTransisi =
    | {
          ok: true;
          aksi: AksiGate;
          statusBaru: StatusKanonik;
          subPosisiBaru: SubPosisi | null;
          gedungTerakhirBaru: string | null;
      }
    | { ok: false; alasan: string };

/**
 * Normalisasi status lama → kanonik. Juga mengembalikan nilai subPosisi yang
 * TERSIRAT oleh status lama, dipakai HANYA bila subPosisi di input null.
 */
export function normalkanStatus(
    status: StatusMentah,
    subPosisi: SubPosisi | null | undefined
): { status: StatusKanonik; subPosisi: SubPosisi | null } {
    switch (status) {
        case "DISETUJUI":
            return { status: "MENUNGGU_CHECKIN", subPosisi: null };
        case "DI_AREA_GEDUNG":
            return { status: "DI_AREA_TUJUAN", subPosisi: subPosisi ?? "DI_AREA" };
        case "DI_LOBBY":
        case "BERTEMU_KARYAWAN":
            return { status: "DI_AREA_TUJUAN", subPosisi: subPosisi ?? "DI_RUANGAN" };
        default:
            return { status, subPosisi: subPosisi ?? null };
    }
}

function samaGedung(a: string | null | undefined, b: string | null | undefined): boolean {
    return (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();
}

/**
 * Tentukan transisi berikutnya untuk satu scan.
 *
 * Mengembalikan { ok:true, ... } bila transisi sah, atau { ok:false, alasan }
 * berisi pesan bahasa Indonesia yang bisa langsung ditampilkan ke petugas.
 */
export function tentukanTransisi(inp: InputTransisi): HasilTransisi {
    const { status, subPosisi } = normalkanStatus(inp.status, inp.subPosisi);
    const gedungTerakhir = inp.gedungTerakhir ?? null;
    const gedungTujuan = (inp.gedungTujuan ?? "").trim();
    const gedungGate = (inp.gedungGate ?? "").trim();

    // Status final — tidak boleh scan lagi.
    if (status === "SELESAI") return { ok: false, alasan: "Kunjungan sudah selesai." };
    if (status === "DITOLAK") return { ok: false, alasan: "Tamu ditolak, akses tidak diberikan." };
    if (status === "DIBATALKAN") return { ok: false, alasan: "Kunjungan dibatalkan." };
    if (status === "MENUNGGU_PERSETUJUAN") {
        return { ok: false, alasan: "Reservasi belum disetujui oleh karyawan tujuan." };
    }

    // ── GATE UTAMA ───────────────────────────────────────────────────────────
    if (inp.modeGate === "UTAMA") {
        // Check-in pertama.
        if (status === "MENUNGGU_CHECKIN") {
            return {
                ok: true,
                aksi: "CHECKIN_UTAMA",
                statusBaru: "DI_KAWASAN",
                subPosisiBaru: null,
                gedungTerakhirBaru: gedungTerakhir,
            };
        }
        // Pulang langsung (belum sempat masuk gedung).
        if (status === "DI_KAWASAN") {
            return {
                ok: true,
                aksi: "CHECKOUT_UTAMA",
                statusBaru: "SELESAI",
                subPosisiBaru: null,
                gedungTerakhirBaru: gedungTerakhir,
            };
        }
        // Pulang normal (sudah check-out area).
        if (status === "MENUNGGU_CHECKOUT_UTAMA") {
            return {
                ok: true,
                aksi: "CHECKOUT_UTAMA",
                statusBaru: "SELESAI",
                subPosisiBaru: null,
                gedungTerakhirBaru: gedungTerakhir,
            };
        }
        // Masih di dalam gedung — tidak boleh langsung ke gate utama.
        if (status === "DI_AREA_TUJUAN") {
            return {
                ok: false,
                alasan:
                    "Tamu masih berada di dalam gedung. Lakukan check-out area/lobby terlebih dahulu.",
            };
        }
        return { ok: false, alasan: "Status tamu tidak valid untuk gate utama." };
    }

    // ── GATE AREA (gedung X) ─────────────────────────────────────────────────
    if (inp.modeGate === "AREA") {
        if (!gedungGate) return { ok: false, alasan: "Nama gedung gate wajib diisi." };

        // Check-in area: harus sedang di kawasan + gedung gate = gedung tujuan.
        if (status === "DI_KAWASAN") {
            if (gedungTujuan && !samaGedung(gedungGate, gedungTujuan)) {
                return {
                    ok: false,
                    alasan: `Tamu ini bertujuan ke ${gedungTujuan}, bukan ${gedungGate}.`,
                };
            }
            return {
                ok: true,
                aksi: "CHECKIN_AREA",
                statusBaru: "DI_AREA_TUJUAN",
                subPosisiBaru: "DI_AREA",
                gedungTerakhirBaru: gedungGate,
            };
        }

        // Check-out area: sedang di DI_AREA_TUJUAN dengan subPosisi DI_AREA
        // di gedung yang sama.
        if (status === "DI_AREA_TUJUAN" && subPosisi === "DI_AREA") {
            if (!samaGedung(gedungGate, gedungTerakhir)) {
                return {
                    ok: false,
                    alasan: `Tamu sedang berada di ${gedungTerakhir ?? "gedung lain"}, bukan ${gedungGate}.`,
                };
            }
            return {
                ok: true,
                aksi: "CHECKOUT_AREA",
                statusBaru: "MENUNGGU_CHECKOUT_UTAMA",
                subPosisiBaru: null,
                gedungTerakhirBaru: gedungGate,
            };
        }

        if (status === "MENUNGGU_CHECKIN") {
            return { ok: false, alasan: "Tamu belum check-in di gate utama." };
        }
        if (status === "DI_AREA_TUJUAN" && subPosisi === "DI_RUANGAN") {
            return {
                ok: false,
                alasan: "Tamu masih berada di ruangan. Lakukan check-out lobby terlebih dahulu.",
            };
        }
        if (status === "MENUNGGU_CHECKOUT_UTAMA") {
            return {
                ok: false,
                alasan: "Tamu sudah check-out dari area. Lanjut ke gate utama untuk pulang.",
            };
        }
        return { ok: false, alasan: "Status tamu tidak valid untuk gate area." };
    }

    // ── GATE LOBBY (gedung X) ────────────────────────────────────────────────
    if (inp.modeGate === "LOBBY") {
        if (!gedungGate) return { ok: false, alasan: "Nama gedung gate wajib diisi." };

        // Check-in lobby: sedang di DI_AREA_TUJUAN + DI_AREA + gedung sama.
        if (status === "DI_AREA_TUJUAN" && subPosisi === "DI_AREA") {
            if (!samaGedung(gedungGate, gedungTerakhir)) {
                return {
                    ok: false,
                    alasan: `Tamu sedang berada di ${gedungTerakhir ?? "gedung lain"}, bukan ${gedungGate}.`,
                };
            }
            return {
                ok: true,
                aksi: "CHECKIN_LOBBY",
                statusBaru: "DI_AREA_TUJUAN",
                subPosisiBaru: "DI_RUANGAN",
                gedungTerakhirBaru: gedungGate,
            };
        }

        // Check-out lobby: DI_AREA_TUJUAN + DI_RUANGAN + gedung sama.
        if (status === "DI_AREA_TUJUAN" && subPosisi === "DI_RUANGAN") {
            if (!samaGedung(gedungGate, gedungTerakhir)) {
                return {
                    ok: false,
                    alasan: `Tamu sedang berada di ${gedungTerakhir ?? "gedung lain"}, bukan ${gedungGate}.`,
                };
            }
            return {
                ok: true,
                aksi: "CHECKOUT_LOBBY",
                statusBaru: "MENUNGGU_CHECKOUT_UTAMA",
                subPosisiBaru: null,
                gedungTerakhirBaru: gedungGate,
            };
        }

        if (status === "MENUNGGU_CHECKIN") {
            return { ok: false, alasan: "Tamu belum check-in di gate utama." };
        }
        if (status === "DI_KAWASAN") {
            return { ok: false, alasan: "Tamu belum check-in di gate area gedung." };
        }
        if (status === "MENUNGGU_CHECKOUT_UTAMA") {
            return {
                ok: false,
                alasan: "Tamu sudah check-out dari area. Lanjut ke gate utama untuk pulang.",
            };
        }
        return { ok: false, alasan: "Status tamu tidak valid untuk gate lobby." };
    }

    return { ok: false, alasan: "Mode gate tidak dikenal." };
}
