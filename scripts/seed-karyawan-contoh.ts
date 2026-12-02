/**
 * Dry-run seed karyawan contoh (minimal lima) untuk dropdown "Konfirmasi
 * Karyawan Tujuan". Dipanggil hanya bila tabel Karyawan kosong atau tidak
 * memuat nama-nama berikut.
 *
 * Mode:
 *   DRY_RUN=1 (default) → cetak rencana, tidak menulis DB
 *   DRY_RUN=0           → upsert ke DB
 *
 * ID karyawan (PKC-###) di UI diturunkan dari kolom `Karyawan.id` auto-increment.
 * Jadi tak ada kolom idKaryawan terpisah yang perlu diset.
 */

import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const DRY_RUN = (process.env.DRY_RUN ?? "1") !== "0";

type Entri = { nama: string; departemen: string };

const CONTOH: Entri[] = [
    { nama: "Riza", departemen: "Departemen IT" },
    { nama: "Yoyo", departemen: "Departemen Humas" },
    { nama: "Susi", departemen: "Departemen Keuangan" },
    { nama: "Juy", departemen: "Departemen Produksi" },
    { nama: "Mumun", departemen: "Departemen Sekretaris" },
];

async function main() {
    console.log(`[seed-karyawan-contoh] mode=${DRY_RUN ? "DRY-RUN" : "APPLY"}`);

    for (const e of CONTOH) {
        // Pastikan departemen ada (upsert ringan dengan gedung default).
        const dep = await prisma.departemen.findUnique({ where: { nama: e.departemen } });
        if (!dep) {
            console.log(`  departemen "${e.departemen}" tidak ada — akan dibuat`);
            if (!DRY_RUN) {
                await prisma.departemen.create({
                    data: { nama: e.departemen, gedung: "Gedung Administrasi" },
                });
            }
        }

        // Cek duplikat berdasarkan nama+departemen (nama Karyawan tidak unik).
        const depRow = await prisma.departemen.findUnique({ where: { nama: e.departemen } });
        const sudahAda = depRow
            ? await prisma.karyawan.findFirst({
                  where: { nama: e.nama, departemenId: depRow.id, aktif: true },
                  select: { id: true },
              })
            : null;

        if (sudahAda) {
            console.log(`  SKIP: ${e.nama} - ${e.departemen} (sudah ada, id=${sudahAda.id})`);
            continue;
        }

        console.log(`  CREATE: ${e.nama} - ${e.departemen}`);
        if (!DRY_RUN) {
            const d = await prisma.departemen.findUnique({
                where: { nama: e.departemen },
                select: { id: true },
            });
            if (!d) throw new Error(`Departemen "${e.departemen}" tidak ada setelah upsert`);
            const k = await prisma.karyawan.create({
                data: { nama: e.nama, departemenId: d.id, aktif: true },
            });
            console.log(`    → dibuat id=${k.id} (UI: PKC-${String(k.id).padStart(3, "0")})`);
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
