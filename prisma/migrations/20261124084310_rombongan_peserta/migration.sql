-- AlterTable
ALTER TABLE `AnggotaRombongan` ADD COLUMN `statusAkses` ENUM('MENUNGGU_PERSETUJUAN', 'DISETUJUI', 'DITOLAK', 'DI_KAWASAN', 'DI_AREA_GEDUNG', 'DI_LOBBY', 'BERTEMU_KARYAWAN', 'SELESAI', 'DIBATALKAN') NOT NULL DEFAULT 'MENUNGGU_PERSETUJUAN';

-- AlterTable
ALTER TABLE `LogTracking` ADD COLUMN `anggotaRombonganId` INTEGER NULL;

-- AlterTable
ALTER TABLE `gate_event` ADD COLUMN `anggotaRombonganId` INTEGER NULL;

-- AlterTable
ALTER TABLE `gate_pending` ADD COLUMN `anggotaRombonganId` INTEGER NULL;

-- AddForeignKey
ALTER TABLE `LogTracking` ADD CONSTRAINT `LogTracking_anggotaRombonganId_fkey` FOREIGN KEY (`anggotaRombonganId`) REFERENCES `AnggotaRombongan`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `gate_event` ADD CONSTRAINT `gate_event_anggotaRombonganId_fkey` FOREIGN KEY (`anggotaRombonganId`) REFERENCES `AnggotaRombongan`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `gate_pending` ADD CONSTRAINT `gate_pending_anggotaRombonganId_fkey` FOREIGN KEY (`anggotaRombonganId`) REFERENCES `AnggotaRombongan`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
