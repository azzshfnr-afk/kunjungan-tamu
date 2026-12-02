/**
 * Dry-run skrip backfill kasus "record Tamu terpisah untuk orang yang sama"
 * (contoh: Rachma yang pernah ganti email sehingga ada 2 baris Tamu).
 *
 * Jalankan dulu dengan DRY_RUN=1 (default) untuk melihat rencana. Setelah
 * Anda setujui, jalankan dengan DRY_RUN=0 npx tsx scripts/backfill-rachma.ts
 * dari kunjungan-tamu/.
 *
 * Logika:
 *   1) Cari semua baris Tamu yang memiliki NIK sama.
 *   2) Pilih baris "kanonik" = id terbesar (registrasi terbaru) — asumsi
 *      Anda bisa override lewat ENV TAMU_ID_KANONIK.
 *   3) Untuk setiap baris lain dengan NIK sama (ARCHIVED):
 *        a) Pindahkan RiwayatStatusTamu.tamuId ARCHIVED → kanonik.
 *        b) Isi aktualCheckIn kanonik = min(CHECKIN_UTAMA.waktu) bila belum terisi.
 *        c) Isi aktualCheckOut kanonik = max(CHECKOUT_UTAMA.waktu) bila belum terisi.
 *        d) Set ARCHIVED.statusAkses = "DIBATALKAN" (atau hapus bila Anda mau).
 *   4) TIDAK menyentuh IdentitasTamu/WajahTamu (sudah bersama lewat NIK).
 */

import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const DRY_RUN = (process.env.DRY_RUN ?? "1") !== "0";
const NAMA_FILTER = process.env.NAMA_FILTER ?? "RACHMA";

async function main() {
    console.log(`[backfill] mode=${DRY_RUN ? "DRY-RUN" : "APPLY"} filter=${NAMA_FILTER}`);

    const kandidat = await prisma.tamu.findMany({
        where: { namaTamu: { contains: NAMA_FILTER } },
        orderBy: { id: "desc" },
        select: { id: true, namaTamu: true, nik: true, email: true, statusAkses: true, karyawanDituju: true, departemen: true, aktualCheckIn: true, aktualCheckOut: true, waktuCheckIn: true, waktuCheckOut: true },
    });
    if (kandidat.length === 0) {
        console.log("Tidak ada baris cocok.");
        return;
    }
    console.table(kandidat);

    // Kelompokkan per NIK (abaikan NIK null).
    const perNik = new Map<string, typeof kandidat>();
    for (const t of kandidat) {
        if (!t.nik) continue;
        const arr = perNik.get(t.nik) ?? [];
        arr.push(t);
        perNik.set(t.nik, arr);
    }

    for (const [nik, baris] of perNik) {
        if (baris.length < 2) continue;
        const kanonik = Number(process.env.TAMU_ID_KANONIK) || baris[0].id;
        const diarsip = baris.filter((b) => b.id !== kanonik).map((b) => b.id);
        console.log(`\n[NIK ${nik}] kanonik=${kanonik} arsip=${diarsip.join(",")}`);

        for (const archivedId of diarsip) {
            const riwayat = await prisma.riwayatStatusTamu.findMany({
                where: { tamuId: archivedId },
                select: { id: true, aksi: true, waktu: true },
                orderBy: { waktu: "asc" },
            });
            console.log(`  Riwayat dipindahkan (${riwayat.length} baris) dari ${archivedId} → ${kanonik}`);
            const checkinUtama = riwayat.find((r) => r.aksi === "CHECKIN_UTAMA");
            const checkoutUtama = [...riwayat].reverse().find((r) => r.aksi === "CHECKOUT_UTAMA");
            console.log(
                `  → CHECKIN_UTAMA=${checkinUtama?.waktu ?? "-"}  CHECKOUT_UTAMA=${checkoutUtama?.waktu ?? "-"}`
            );

            if (!DRY_RUN) {
                await prisma.$transaction(async (tx) => {
                    await tx.riwayatStatusTamu.updateMany({
                        where: { tamuId: archivedId },
                        data: { tamuId: kanonik },
                    });
                    const patch: Record<string, unknown> = {};
                    const kan = await tx.tamu.findUnique({
                        where: { id: kanonik },
                        select: { aktualCheckIn: true, aktualCheckOut: true },
                    });
                    if (!kan?.aktualCheckIn && checkinUtama)
                        patch.aktualCheckIn = checkinUtama.waktu;
                    if (!kan?.aktualCheckOut && checkoutUtama)
                        patch.aktualCheckOut = checkoutUtama.waktu;
                    if (Object.keys(patch).length) {
                        await tx.tamu.update({ where: { id: kanonik }, data: patch });
                    }
                    await tx.tamu.update({
                        where: { id: archivedId },
                        data: { statusAkses: "DIBATALKAN" },
                    });
                });
                console.log(`  APPLIED pada archived=${archivedId}`);
            }
        }
    }

    console.log(`\n${DRY_RUN ? "[DRY-RUN] tidak ada perubahan ditulis." : "[APPLY] perubahan ditulis."}`);
}

main()
    .catch((e) => {
        console.error(e);
        process.exit(1);
    })
    .finally(() => prisma.$disconnect());
