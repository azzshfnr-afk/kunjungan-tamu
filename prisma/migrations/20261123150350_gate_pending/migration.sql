-- CreateTable
CREATE TABLE `gate_pending` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `tamuId` INTEGER NOT NULL,
    `gate` ENUM('GATE_UTAMA', 'GATE_AREA', 'GATE_LOBBY', 'CHECK_IN', 'CHECK_OUT') NOT NULL,
    `metode` ENUM('FACE_1TO1', 'FACE_1TON', 'QR_SAJA', 'NFC', 'MANUAL') NOT NULL,
    `cocok` BOOLEAN NOT NULL,
    `skor` DOUBLE NULL,
    `ambang` DOUBLE NULL,
    `modelVersi` VARCHAR(64) NULL,
    `namaTamu` VARCHAR(150) NOT NULL,
    `identitasNama` VARCHAR(150) NULL,
    `status` ENUM('MENUNGGU', 'DISETUJUI', 'DITOLAK', 'KEDALUWARSA') NOT NULL DEFAULT 'MENUNGGU',
    `diprosesOleh` VARCHAR(100) NULL,
    `diprosesPada` DATETIME(3) NULL,
    `gateEventId` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `gate_pending_status_gate_createdAt_idx`(`status`, `gate`, `createdAt`),
    INDEX `gate_pending_tamuId_idx`(`tamuId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `gate_pending` ADD CONSTRAINT `gate_pending_tamuId_fkey` FOREIGN KEY (`tamuId`) REFERENCES `Tamu`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
