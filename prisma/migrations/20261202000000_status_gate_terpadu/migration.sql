-- ═══════════════════════════════════════════════════════════════════════════
-- Status Gate Terpadu (aditif). Tidak ada DROP/RENAME. Tidak backfill — nilai
-- lama (DISETUJUI, DI_AREA_GEDUNG, DI_LOBBY, BERTEMU_KARYAWAN) TETAP dipakai
-- app/api/gate/* dan dashboard existing.
--
-- Pemetaan lama → baru (dokumentasi, bukan eksekusi):
--   DISETUJUI            → MENUNGGU_CHECKIN
--   DI_AREA_GEDUNG       → DI_AREA_TUJUAN (subPosisi=DI_AREA)
--   DI_LOBBY             → DI_AREA_TUJUAN (subPosisi=DI_AREA/DI_RUANGAN)
--   BERTEMU_KARYAWAN     → DI_AREA_TUJUAN (subPosisi=DI_RUANGAN)
-- Transisi baru:
--   MENUNGGU_PERSETUJUAN → MENUNGGU_CHECKIN → DI_KAWASAN → DI_AREA_TUJUAN
--      → MENUNGGU_CHECKOUT_UTAMA → SELESAI
-- ═══════════════════════════════════════════════════════════════════════════

-- (A) Tambah nilai baru ke enum StatusAkses pada Tamu dan AnggotaRombongan.
ALTER TABLE `Tamu`
    MODIFY `statusAkses` ENUM(
        'MENUNGGU_PERSETUJUAN',
        'DISETUJUI',
        'DITOLAK',
        'DI_KAWASAN',
        'DI_AREA_GEDUNG',
        'DI_LOBBY',
        'BERTEMU_KARYAWAN',
        'SELESAI',
        'DIBATALKAN',
        'MENUNGGU_CHECKIN',
        'DI_AREA_TUJUAN',
        'MENUNGGU_CHECKOUT_UTAMA'
    ) NOT NULL DEFAULT 'MENUNGGU_PERSETUJUAN';

ALTER TABLE `AnggotaRombongan`
    MODIFY `statusAkses` ENUM(
        'MENUNGGU_PERSETUJUAN',
        'DISETUJUI',
        'DITOLAK',
        'DI_KAWASAN',
        'DI_AREA_GEDUNG',
        'DI_LOBBY',
        'BERTEMU_KARYAWAN',
        'SELESAI',
        'DIBATALKAN',
        'MENUNGGU_CHECKIN',
        'DI_AREA_TUJUAN',
        'MENUNGGU_CHECKOUT_UTAMA'
    ) NOT NULL DEFAULT 'MENUNGGU_PERSETUJUAN';

-- (B) Field baru di Tamu.
ALTER TABLE `Tamu`
    ADD COLUMN `subPosisi` ENUM('DI_AREA', 'DI_RUANGAN') NULL,
    ADD COLUMN `gedungTerakhir` VARCHAR(120) NULL;

-- (B) Field baru di AnggotaRombongan.
ALTER TABLE `AnggotaRombongan`
    ADD COLUMN `subPosisi` ENUM('DI_AREA', 'DI_RUANGAN') NULL,
    ADD COLUMN `gedungTerakhir` VARCHAR(120) NULL;

-- (C) Tabel baru RiwayatStatusTamu.
CREATE TABLE `riwayat_status_tamu` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `tamuId` INTEGER NOT NULL,
    `anggotaId` INTEGER NULL,
    `statusLama` ENUM(
        'MENUNGGU_PERSETUJUAN','DISETUJUI','DITOLAK','DI_KAWASAN',
        'DI_AREA_GEDUNG','DI_LOBBY','BERTEMU_KARYAWAN','SELESAI','DIBATALKAN',
        'MENUNGGU_CHECKIN','DI_AREA_TUJUAN','MENUNGGU_CHECKOUT_UTAMA'
    ) NULL,
    `statusBaru` ENUM(
        'MENUNGGU_PERSETUJUAN','DISETUJUI','DITOLAK','DI_KAWASAN',
        'DI_AREA_GEDUNG','DI_LOBBY','BERTEMU_KARYAWAN','SELESAI','DIBATALKAN',
        'MENUNGGU_CHECKIN','DI_AREA_TUJUAN','MENUNGGU_CHECKOUT_UTAMA'
    ) NULL,
    `subPosisiLama` ENUM('DI_AREA','DI_RUANGAN') NULL,
    `subPosisiBaru` ENUM('DI_AREA','DI_RUANGAN') NULL,
    `aksi` ENUM(
        'CHECKIN_UTAMA','CHECKOUT_UTAMA','CHECKIN_AREA','CHECKOUT_AREA',
        'CHECKIN_LOBBY','CHECKOUT_LOBBY','SCAN_DITOLAK','PERUBAHAN_ADMIN'
    ) NOT NULL,
    `modeGate` VARCHAR(40) NULL,
    `gedung` VARCHAR(120) NULL,
    `petugasId` VARCHAR(100) NULL,
    `skorWajah` DOUBLE NULL,
    `catatan` TEXT NULL,
    `waktu` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `riwayat_status_tamu_tamuId_waktu_idx`(`tamuId`, `waktu`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `riwayat_status_tamu`
    ADD CONSTRAINT `riwayat_status_tamu_tamuId_fkey`
    FOREIGN KEY (`tamuId`) REFERENCES `Tamu`(`id`)
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `riwayat_status_tamu`
    ADD CONSTRAINT `riwayat_status_tamu_anggotaId_fkey`
    FOREIGN KEY (`anggotaId`) REFERENCES `AnggotaRombongan`(`id`)
    ON DELETE SET NULL ON UPDATE CASCADE;
