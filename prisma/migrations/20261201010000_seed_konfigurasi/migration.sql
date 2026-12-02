-- Seed kunci konfigurasi kebijakan (idempoten). Nilai bisa diubah super admin.
INSERT IGNORE INTO `Konfigurasi` (`kunci`, `nilai`, `updatedAt`) VALUES
  ('satpam_retensi_hari', '0', NOW(3)),
  ('jam_operasional_mulai', '', NOW(3)),
  ('jam_operasional_selesai', '', NOW(3)),
  ('masa_berlaku_tiket_jam', '24', NOW(3)),
  ('dss_ambang_disarankan', '0.60', NOW(3)),
  ('dss_ambang_pertimbangkan', '0.40', NOW(3));
