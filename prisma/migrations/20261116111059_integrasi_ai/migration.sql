/*
  Warnings:

  - A unique constraint covering the columns `[tiketToken]` on the table `Tamu` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[kodeKunjungan]` on the table `Tamu` will be added. If there are existing duplicate values, this will fail.

*/
-- DropForeignKey
ALTER TABLE `LogTracking` DROP FOREIGN KEY `LogTracking_kartuNfcId_fkey`;

-- AlterTable
ALTER TABLE `AnggotaRombongan` ADD COLUMN `identitasTamuId` INTEGER NULL,
    ADD COLUMN `ktpPath` VARCHAR(255) NULL,
    ADD COLUMN `nik` VARCHAR(32) NULL,
    ADD COLUMN `selfiePath` VARCHAR(255) NULL;

-- AlterTable
ALTER TABLE `LogTracking` MODIFY `kartuNfcId` INTEGER NULL;

-- AlterTable
ALTER TABLE `Tamu` ADD COLUMN `identitasTamuId` INTEGER NULL,
    ADD COLUMN `kodeKunjungan` VARCHAR(20) NULL,
    ADD COLUMN `ktpPath` VARCHAR(255) NULL,
    ADD COLUMN `nfcKembali` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `reminderTerakhirDikirim` DATETIME(3) NULL,
    ADD COLUMN `riwayatTap` JSON NULL,
    ADD COLUMN `selfiePath` VARCHAR(255) NULL,
    ADD COLUMN `statusAkses` ENUM('MENUNGGU_PERSETUJUAN', 'DISETUJUI', 'DITOLAK', 'DI_KAWASAN', 'DI_AREA_GEDUNG', 'DI_LOBBY', 'BERTEMU_KARYAWAN', 'SELESAI', 'DIBATALKAN') NOT NULL DEFAULT 'MENUNGGU_PERSETUJUAN',
    ADD COLUMN `tiketToken` VARCHAR(80) NULL,
    ADD COLUMN `waktuNfcKembali` DATETIME(3) NULL;

-- CreateTable
CREATE TABLE `identitas_tamu` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `nikHash` VARCHAR(64) NOT NULL,
    `nik` VARCHAR(32) NOT NULL,
    `nama` VARCHAR(150) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `identitas_tamu_nikHash_key`(`nikHash`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `wajah_tamu` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `identitasTamuId` INTEGER NOT NULL,
    `embedding` LONGBLOB NOT NULL,
    `dimensi` INTEGER NOT NULL DEFAULT 512,
    `modelVersi` VARCHAR(64) NOT NULL,
    `kualitas` DOUBLE NULL,
    `fotoPath` VARCHAR(255) NULL,
    `aktif` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `wajah_tamu_identitasTamuId_aktif_idx`(`identitasTamuId`, `aktif`),
    INDEX `wajah_tamu_modelVersi_idx`(`modelVersi`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `wajah_pending` (
    `id` VARCHAR(36) NOT NULL,
    `embedding` LONGBLOB NOT NULL,
    `dimensi` INTEGER NOT NULL DEFAULT 512,
    `modelVersi` VARCHAR(64) NOT NULL,
    `kualitas` DOUBLE NULL,
    `fotoPath` VARCHAR(255) NULL,
    `dipakai` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `wajah_pending_createdAt_idx`(`createdAt`),
    INDEX `wajah_pending_dipakai_idx`(`dipakai`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `hasil_ocr_ktp` (
    `id` VARCHAR(36) NOT NULL,
    `namaOcr` VARCHAR(150) NULL,
    `nikOcr` VARCHAR(32) NULL,
    `confNama` DOUBLE NULL,
    `confNik` DOUBLE NULL,
    `skorDeteksi` DOUBLE NULL,
    `modelDeteksi` VARCHAR(64) NULL,
    `modelOcr` VARCHAR(64) NULL,
    `latencyMs` INTEGER NULL,
    `fotoAsliPath` VARCHAR(255) NULL,
    `fotoCropPath` VARCHAR(255) NULL,
    `namaFinal` VARCHAR(150) NULL,
    `nikFinal` VARCHAR(32) NULL,
    `namaDikoreksi` BOOLEAN NOT NULL DEFAULT false,
    `nikDikoreksi` BOOLEAN NOT NULL DEFAULT false,
    `tamuId` INTEGER NULL,
    `peran` ENUM('UTAMA', 'ROMBONGAN') NOT NULL DEFAULT 'UTAMA',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `hasil_ocr_ktp_tamuId_idx`(`tamuId`),
    INDEX `hasil_ocr_ktp_createdAt_idx`(`createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `gate_event` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `tamuId` INTEGER NOT NULL,
    `gate` ENUM('GATE_UTAMA', 'GATE_AREA', 'GATE_LOBBY', 'CHECK_IN', 'CHECK_OUT') NOT NULL,
    `metode` ENUM('FACE_1TO1', 'FACE_1TON', 'QR_SAJA', 'NFC', 'MANUAL') NOT NULL,
    `hasil` ENUM('DITERIMA', 'DITOLAK', 'MANUAL_OVERRIDE', 'GAGAL_TEKNIS') NOT NULL,
    `skor` DOUBLE NULL,
    `ambang` DOUBLE NULL,
    `modelVersi` VARCHAR(64) NULL,
    `latencyMs` INTEGER NULL,
    `petugas` VARCHAR(100) NULL,
    `catatan` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `gate_event_tamuId_createdAt_idx`(`tamuId`, `createdAt`),
    INDEX `gate_event_gate_createdAt_idx`(`gate`, `createdAt`),
    INDEX `gate_event_hasil_idx`(`hasil`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `evaluasi_dss` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `tamuId` INTEGER NOT NULL,
    `metode` VARCHAR(16) NOT NULL,
    `skor` DOUBLE NOT NULL,
    `peringkat` INTEGER NULL,
    `rekomendasi` VARCHAR(32) NOT NULL,
    `detailKriteria` JSON NOT NULL,
    `bobotVersi` VARCHAR(32) NULL,
    `keputusanKaryawan` VARCHAR(32) NULL,
    `alasanKeputusan` TEXT NULL,
    `diputuskanOleh` VARCHAR(100) NULL,
    `diputuskanPada` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `evaluasi_dss_tamuId_idx`(`tamuId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `sesi_chat` (
    `id` VARCHAR(36) NOT NULL,
    `tamuId` INTEGER NULL,
    `peran` VARCHAR(16) NOT NULL DEFAULT 'TAMU',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `sesi_chat_tamuId_idx`(`tamuId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `pesan_chat` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `sesiId` VARCHAR(36) NOT NULL,
    `dariTamu` BOOLEAN NOT NULL,
    `isi` TEXT NOT NULL,
    `chunkRujukan` JSON NULL,
    `ditolak` BOOLEAN NOT NULL DEFAULT false,
    `latencyMs` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `pesan_chat_sesiId_createdAt_idx`(`sesiId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE UNIQUE INDEX `Tamu_tiketToken_key` ON `Tamu`(`tiketToken`);

-- CreateIndex
CREATE UNIQUE INDEX `Tamu_kodeKunjungan_key` ON `Tamu`(`kodeKunjungan`);

-- CreateIndex
CREATE INDEX `Tamu_statusAkses_tanggalKunjungan_idx` ON `Tamu`(`statusAkses`, `tanggalKunjungan`);

-- AddForeignKey
ALTER TABLE `Tamu` ADD CONSTRAINT `Tamu_identitasTamuId_fkey` FOREIGN KEY (`identitasTamuId`) REFERENCES `identitas_tamu`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `LogTracking` ADD CONSTRAINT `LogTracking_kartuNfcId_fkey` FOREIGN KEY (`kartuNfcId`) REFERENCES `KartuNfc`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AnggotaRombongan` ADD CONSTRAINT `AnggotaRombongan_identitasTamuId_fkey` FOREIGN KEY (`identitasTamuId`) REFERENCES `identitas_tamu`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `wajah_tamu` ADD CONSTRAINT `wajah_tamu_identitasTamuId_fkey` FOREIGN KEY (`identitasTamuId`) REFERENCES `identitas_tamu`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `hasil_ocr_ktp` ADD CONSTRAINT `hasil_ocr_ktp_tamuId_fkey` FOREIGN KEY (`tamuId`) REFERENCES `Tamu`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `gate_event` ADD CONSTRAINT `gate_event_tamuId_fkey` FOREIGN KEY (`tamuId`) REFERENCES `Tamu`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `evaluasi_dss` ADD CONSTRAINT `evaluasi_dss_tamuId_fkey` FOREIGN KEY (`tamuId`) REFERENCES `Tamu`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pesan_chat` ADD CONSTRAINT `pesan_chat_sesiId_fkey` FOREIGN KEY (`sesiId`) REFERENCES `sesi_chat`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
