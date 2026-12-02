-- AlterTable
ALTER TABLE `AnggotaRombongan` ADD COLUMN `tiketToken` VARCHAR(80) NULL;

-- CreateIndex
CREATE UNIQUE INDEX `AnggotaRombongan_tiketToken_key` ON `AnggotaRombongan`(`tiketToken`);
