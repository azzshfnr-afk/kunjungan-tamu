-- Tambahan field khusus Tamu VIP (aditif, nullable — tamu reguler tidak terpengaruh).
-- waktuKunjungan: rencana waktu kunjungan VIP yang diinput saat pendaftaran.
-- jumlahTamu: jumlah total tamu rombongan VIP (angka, menggantikan baris AnggotaRombongan dummy).
ALTER TABLE `Tamu` ADD COLUMN `waktuKunjungan` DATETIME(3) NULL;
ALTER TABLE `Tamu` ADD COLUMN `jumlahTamu` INTEGER NULL;
