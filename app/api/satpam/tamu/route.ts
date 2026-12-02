import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { bacaKonfigAngka } from "@/lib/konfigurasi";

export async function GET() {
  try {
    // Retensi tampilan satpam (Fase 4): tampilkan tamu HANYA selama hari
    // check-out-nya belum lewat — sampai akhir hari (23:59 Asia/Jakarta) tanggal
    // check-out, PLUS tenggang hari opsional dari konfigurasi (satpam_retensi_hari).
    // Data TIDAK dihapus; ini hanya filter tampilan. Batas hari di zona Asia/Jakarta.
    const tglJakarta = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }); // "YYYY-MM-DD"
    const awalHariIni = new Date(`${tglJakarta}T00:00:00+07:00`);
    const besokHariIni = new Date(awalHariIni.getTime() + 24 * 60 * 60 * 1000);
    const tenggangHari = Math.max(0, Math.floor(await bacaKonfigAngka("satpam_retensi_hari", 0)));
    const batasBawahCheckout = new Date(awalHariIni.getTime() - tenggangHari * 24 * 60 * 60 * 1000);

    const dataTamu = await prisma.tamu.findMany({
      where: {
        // Dua kelompok ditampilkan bersama:
        //   (a) Tamu "aktif" hari ini — bukan DITOLAK/DIBATALKAN, cek-in sudah
        //       tiba atau akan tiba, hari check-out belum lewat.
        //   (b) Tamu SELESAI yang DATE(aktualCheckOut) (fallback waktuCheckOut)
        //       + satpam_retensi_hari >= CURDATE() — supaya tabel satpam masih
        //       menampilkan yang baru saja selesai hari ini + tenggang retensi.
        AND: [
          { statusAkses: { notIn: ["DITOLAK", "DIBATALKAN"] } },
          {
            OR: [
              {
                // Kelompok (a): bukan SELESAI, cek-in lampau/besok, cek-out belum lewat.
                statusAkses: { not: "SELESAI" },
                waktuCheckIn: { lt: besokHariIni },
                waktuCheckOut: { gte: batasBawahCheckout },
              },
              {
                // Kelompok (b): SELESAI, retensi pakai aktualCheckOut bila ada,
                // fallback ke waktuCheckOut.
                statusAkses: "SELESAI",
                OR: [
                  { aktualCheckOut: { gte: batasBawahCheckout } },
                  { aktualCheckOut: null, waktuCheckOut: { gte: batasBawahCheckout } },
                ],
              },
            ],
          },
        ],
      },
      include: {
        kartuNfc: true,
        anggotaRombongan: true,
        logTracking: true,
        // Aksi terakhir dari alur gate terpadu (RiwayatStatusTamu) — satu baris
        // paling baru dipakai untuk kolom "Aksi" di tabel dashboard petugas.
        riwayatStatus: {
          orderBy: { waktu: "desc" },
          take: 1,
          select: { aksi: true, modeGate: true, gedung: true, waktu: true },
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    const dataTamuTerformat = dataTamu.map((tamu) => {
      let riwayatGabungan = [];
      
      if (Array.isArray(tamu.riwayatTap)) {
        riwayatGabungan = tamu.riwayatTap;
      } else if (typeof tamu.riwayatTap === "string") {
        try { riwayatGabungan = JSON.parse(tamu.riwayatTap); } catch(e){}
      }

      if (tamu.logTracking && tamu.logTracking.length > 0) {
        const logMapped = tamu.logTracking.map(log => ({
          lokasiGate: log.lokasiTap,
          waktuTap: log.waktuTap,
          jenisTap: log.jenisTap
        }));
        
        riwayatGabungan = [...riwayatGabungan, ...logMapped];
      }

      const aksiTerakhir = tamu.riwayatStatus[0] ?? null;
      return {
        ...tamu,
        riwayatTap: riwayatGabungan,
        aksiTerakhir,
      };
    });

    return NextResponse.json(
      { message: "Sukses", data: dataTamuTerformat }, 
      { status: 200 }
    );
  } catch (error: any) {
    console.error("GET SATPAM ERROR:", error);
    return NextResponse.json(
      { message: "Gagal", error: error.message },
      { status: 500 }
    );
  }
}