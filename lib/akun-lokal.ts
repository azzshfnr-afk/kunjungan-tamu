/**
 * Akun demo untuk mode AUTH_MODE=local (tanpa SSO), dipakai saat sidang/UAT.
 * `username` WAJIB cocok dengan kunci di lib/pemetaan-admin.ts agar dashboard
 * mendapat departemen yang benar. Ganti password sebelum dipakai di luar demo.
 */
export type AkunLokal = {
  username: string;
  password: string;
  name: string;
  email?: string;
  organization?: string;
};

export const AKUN_LOKAL: AkunLokal[] = [
  // Super admin (tier tertinggi). Role SUPER_ADMIN ditentukan di tabel
  // AdminDepartemen (DB), bukan di sini. Login via /karyawan/login lalu auth
  // menaikkan perannya ke SUPER_ADMIN & membuka panel /admin.
  { username: "superadmin", password: "demo1234", name: "Super Admin", email: "superadmin@demo.local", organization: "PT Pupuk Kujang" },
  { username: "admin.it", password: "demo1234", name: "Admin Departemen IT", email: "admin.it@demo.local", organization: "PT Pupuk Kujang" },
  { username: "admin.produksi", password: "demo1234", name: "Admin Departemen Produksi", email: "admin.produksi@demo.local", organization: "PT Pupuk Kujang" },
  { username: "admin.pemeliharaan", password: "demo1234", name: "Admin Departemen Pemeliharaan", email: "admin.pemeliharaan@demo.local", organization: "PT Pupuk Kujang" },
  { username: "admin.k3", password: "demo1234", name: "Admin Departemen K3 & Lingkungan", email: "admin.k3@demo.local", organization: "PT Pupuk Kujang" },
  { username: "admin.sdm", password: "demo1234", name: "Admin Departemen SDM", email: "admin.sdm@demo.local", organization: "PT Pupuk Kujang" },
  { username: "admin.keuangan", password: "demo1234", name: "Admin Departemen Keuangan", email: "admin.keuangan@demo.local", organization: "PT Pupuk Kujang" },
  { username: "admin.pemasaran", password: "demo1234", name: "Admin Departemen Pemasaran", email: "admin.pemasaran@demo.local", organization: "PT Pupuk Kujang" },
  { username: "admin.logistik", password: "demo1234", name: "Admin Departemen Logistik", email: "admin.logistik@demo.local", organization: "PT Pupuk Kujang" },
  { username: "admin.hukum", password: "demo1234", name: "Admin Departemen Hukum & Kepatuhan", email: "admin.hukum@demo.local", organization: "PT Pupuk Kujang" },
  { username: "admin.rnd", password: "demo1234", name: "Admin Departemen Riset & Pengembangan", email: "admin.rnd@demo.local", organization: "PT Pupuk Kujang" },
];

/**
 * Akun satpam/petugas untuk mode lokal. Login lewat /api/auth/satpam akan
 * men-set cookie `petugas_token` yang diterima lib/auth-guard sebagai peran
 * PETUGAS — satu-satunya peran (selain ADMIN) yang boleh memakai
 * POST /api/gate/verify.
 */
export type AkunSatpam = {
  username: string;
  password: string;
  name: string;
  /** Posisi default yang dipilih saat dashboard satpam dibuka. */
  pos?: "gateUtama" | "area";
};

export const AKUN_SATPAM: AkunSatpam[] = [
  { username: "satpam.utama", password: "demo1234", name: "Petugas Keamanan", pos: "gateUtama" },
  { username: "satpam.area", password: "demo1234", name: "Satpam Area Gedung", pos: "area" },
];
