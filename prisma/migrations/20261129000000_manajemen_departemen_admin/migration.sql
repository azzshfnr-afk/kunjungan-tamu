-- CreateTable
CREATE TABLE `Departemen` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `nama` VARCHAR(120) NOT NULL,
    `gedung` VARCHAR(120) NOT NULL,
    `aktif` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Departemen_nama_key`(`nama`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AdminDepartemen` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `username` VARCHAR(80) NOT NULL,
    `nama` VARCHAR(120) NOT NULL,
    `email` VARCHAR(160) NULL,
    `role` VARCHAR(191) NOT NULL DEFAULT 'ADMIN',
    `aktif` BOOLEAN NOT NULL DEFAULT true,
    `departemenId` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `AdminDepartemen_username_key`(`username`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Konfigurasi` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `kunci` VARCHAR(100) NOT NULL,
    `nilai` TEXT NOT NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Konfigurasi_kunci_key`(`kunci`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `AdminDepartemen` ADD CONSTRAINT `AdminDepartemen_departemenId_fkey` FOREIGN KEY (`departemenId`) REFERENCES `Departemen`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- Seed backfill dari daftar hardcoded (idempoten via INSERT IGNORE).
INSERT IGNORE INTO `Departemen` (`nama`, `gedung`, `aktif`, `createdAt`, `updatedAt`) VALUES
  ('Departemen Produksi', 'Gedung Produksi', true, NOW(3), NOW(3)),
  ('Departemen Pemeliharaan', 'Gedung Pemeliharaan', true, NOW(3), NOW(3)),
  ('Departemen K3 & Lingkungan', 'Gedung K3', true, NOW(3), NOW(3)),
  ('Departemen SDM', 'Gedung Administrasi', true, NOW(3), NOW(3)),
  ('Departemen Keuangan', 'Gedung Administrasi', true, NOW(3), NOW(3)),
  ('Departemen Pemasaran', 'Gedung Administrasi', true, NOW(3), NOW(3)),
  ('Departemen Logistik', 'Gedung Logistik', true, NOW(3), NOW(3)),
  ('Departemen IT', 'Gedung Administrasi', true, NOW(3), NOW(3)),
  ('Departemen Hukum & Kepatuhan', 'Gedung Administrasi', true, NOW(3), NOW(3)),
  ('Departemen Riset & Pengembangan', 'Gedung Riset', true, NOW(3), NOW(3));

INSERT IGNORE INTO `AdminDepartemen` (`username`, `nama`, `email`, `role`, `aktif`, `departemenId`, `createdAt`, `updatedAt`) VALUES
  ('superadmin', 'Super Admin', 'superadmin@demo.local', 'SUPER_ADMIN', true, NULL, NOW(3), NOW(3)),
  ('admin.produksi', 'Admin Departemen Produksi', 'admin.produksi@demo.local', 'ADMIN', true, (SELECT id FROM `Departemen` WHERE `nama`='Departemen Produksi'), NOW(3), NOW(3)),
  ('admin.pemeliharaan', 'Admin Departemen Pemeliharaan', 'admin.pemeliharaan@demo.local', 'ADMIN', true, (SELECT id FROM `Departemen` WHERE `nama`='Departemen Pemeliharaan'), NOW(3), NOW(3)),
  ('admin.k3', 'Admin Departemen K3 & Lingkungan', 'admin.k3@demo.local', 'ADMIN', true, (SELECT id FROM `Departemen` WHERE `nama`='Departemen K3 & Lingkungan'), NOW(3), NOW(3)),
  ('admin.sdm', 'Admin Departemen SDM', 'admin.sdm@demo.local', 'ADMIN', true, (SELECT id FROM `Departemen` WHERE `nama`='Departemen SDM'), NOW(3), NOW(3)),
  ('admin.keuangan', 'Admin Departemen Keuangan', 'admin.keuangan@demo.local', 'ADMIN', true, (SELECT id FROM `Departemen` WHERE `nama`='Departemen Keuangan'), NOW(3), NOW(3)),
  ('admin.pemasaran', 'Admin Departemen Pemasaran', 'admin.pemasaran@demo.local', 'ADMIN', true, (SELECT id FROM `Departemen` WHERE `nama`='Departemen Pemasaran'), NOW(3), NOW(3)),
  ('admin.logistik', 'Admin Departemen Logistik', 'admin.logistik@demo.local', 'ADMIN', true, (SELECT id FROM `Departemen` WHERE `nama`='Departemen Logistik'), NOW(3), NOW(3)),
  ('admin.it', 'Admin Departemen IT', 'admin.it@demo.local', 'ADMIN', true, (SELECT id FROM `Departemen` WHERE `nama`='Departemen IT'), NOW(3), NOW(3)),
  ('admin.hukum', 'Admin Departemen Hukum & Kepatuhan', 'admin.hukum@demo.local', 'ADMIN', true, (SELECT id FROM `Departemen` WHERE `nama`='Departemen Hukum & Kepatuhan'), NOW(3), NOW(3)),
  ('admin.rnd', 'Admin Departemen Riset & Pengembangan', 'admin.rnd@demo.local', 'ADMIN', true, (SELECT id FROM `Departemen` WHERE `nama`='Departemen Riset & Pengembangan'), NOW(3), NOW(3));
