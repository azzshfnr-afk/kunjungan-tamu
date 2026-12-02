import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import nodemailer from "nodemailer";

const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS,
  },
});

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const cronToken = searchParams.get("token");
    if (cronToken !== process.env.CRON_SECRET) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const waktuSekarang = new Date();

    // Batas "sudah dikirimi hari ini": 24 jam ke belakang dari sekarang
    const batas24Jam = new Date(waktuSekarang.getTime() - 24 * 60 * 60 * 1000);

    const tamuOverdue = await prisma.tamu.findMany({
      where: {
        // Harus punya email valid
        email: {
          not: null,
          contains: "@",
        },
        // Status masih aktif di dalam area
        statusKunjungan: {
          in: ["Check-in", "Check-in Area", "Masuk Area", "MENUNGGU_GATE_1"],
        },
        // Sudah melewati jadwal checkout
        waktuCheckOut: {
          lt: waktuSekarang,
        },
        // Belum pernah dikirimi reminder dalam 24 jam terakhir
        // (null = belum pernah sama sekali, juga lolos filter ini)
        OR: [
          { reminderTerakhirDikirim: null },
          { reminderTerakhirDikirim: { lt: batas24Jam } },
        ],
      },
    });

    if (tamuOverdue.length === 0) {
      return NextResponse.json({
        message: "Aman, tidak ada tamu overdue yang perlu diingatkan.",
      });
    }

    const berhasil: string[] = [];
    const gagal: string[] = [];

    for (const tamu of tamuOverdue) {
      const formatJamDeadline = new Date(tamu.waktuCheckOut).toLocaleTimeString(
        "id-ID",
        { hour: "2-digit", minute: "2-digit" }
      );

      // Hitung sudah berapa lama terlambat untuk ditampilkan di email
      const selisihMs =
        waktuSekarang.getTime() - new Date(tamu.waktuCheckOut).getTime();
      const totalMenit = Math.floor(selisihMs / (1000 * 60));
      const totalJam = Math.floor(totalMenit / 60);
      const totalHari = Math.floor(totalJam / 24);

      let labelTerlambat = "";
      if (totalHari >= 1) {
        const sisaJam = totalJam % 24;
        labelTerlambat =
          sisaJam > 0
            ? `${totalHari} hari ${sisaJam} jam`
            : `${totalHari} hari`;
      } else if (totalJam >= 1) {
        const sisaMenit = totalMenit % 60;
        labelTerlambat =
          sisaMenit > 0
            ? `${totalJam} jam ${sisaMenit} menit`
            : `${totalJam} jam`;
      } else {
        labelTerlambat = `${totalMenit} menit`;
      }

      const formatIdEmail = `PKC-${String(tamu.id).padStart(4, "0")}`;

      const mailOptions = {
        from: `"Sistem Keamanan & Aset" <${process.env.EMAIL_USER}>`,
        to: tamu.email!,
        subject: `⚠️ PERINGATAN KERAS: KARTU AKSES NFC BELUM DIKEMBALIKAN (ID: ${formatIdEmail})`,
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 550px; margin: 0 auto; border: 2px solid #dc2626; border-radius: 10px; overflow: hidden;">
            <div style="background-color: #dc2626; color: white; padding: 20px; text-align: center;">
              <h2 style="margin: 0; font-size: 20px; font-weight: bold;">🚨 PERINGATAN PENGEMBALIAN KARTU NFC</h2>
              <p style="margin: 5px 0 0 0; font-size: 13px;">PT Pupuk Kujang Cikampek - Keamanan Aset</p>
            </div>
            <div style="padding: 25px; color: #333; background-color: #fffafb;">
              <p>Yth. Bapak/Ibu <strong>${tamu.namaTamu}</strong>,</p>
              <p>
                Sistem E-Visitor mendeteksi bahwa batas waktu kunjungan Anda telah
                <strong>BERAKHIR</strong> pada pukul <strong>${formatJamDeadline} WIB</strong>.
                Anda tercatat telah <strong>terlambat selama ${labelTerlambat}</strong> dan
                <strong>BELUM melakukan proses check-out & pengembalian kartu akses</strong>.
              </p>

              <div style="background-color: #fff5f5; border: 1px solid #feb2b2; padding: 15px; border-radius: 8px; margin: 20px 0;">
                <p style="margin: 0 0 8px 0; font-size: 14px; font-weight: bold; color: #9b2c2c;">⚠️ REGULASI KETAT PERUSAHAAN:</p>
                <p style="margin: 0; font-size: 13px; color: #742a2a; line-height: 1.5;">
                  Kartu Akses NFC yang Anda pegang merupakan <strong>Aset Fisik Milik PT Pupuk Kujang</strong>.
                  Kelalaian yang menyebabkan kartu terbawa pulang atau hilang akan dikenakan
                  <strong>Sanksi Tegas, Denda Penggantian, dan Pemblokiran Hak Akses (Blacklist)</strong>.
                </p>
              </div>

              <p style="font-size: 13px; line-height: 1.5;"><strong>Segera lakukan tindakan ini:</strong></p>
              <ol style="font-size: 13px; line-height: 1.5; padding-left: 20px; color: #4a5568;">
                <li>Kembali ke <strong>Pos Penjagaan Satpam Gate Utama</strong> PT Pupuk Kujang.</li>
                <li>Serahkan fisik Kartu Akses NFC Anda kepada petugas satpam yang bertugas.</li>
              </ol>

              <p style="font-size: 12px; color: #718096; margin-top: 20px;">
                📧 Email ini dikirim otomatis setiap 24 jam selama kartu belum dikembalikan.
              </p>

              <div style="margin-top: 25px; border-top: 1px solid #e2e8f0; padding-top: 15px; text-align: center;">
                <p style="font-size: 11px; color: #a0aec0; margin: 0;">© 2026 PT Pupuk Kujang Cikampek - E-Visitor System</p>
              </div>
            </div>
          </div>
        `,
      };

      try {
        await transporter.sendMail(mailOptions);

        // Catat waktu pengiriman agar tidak dikirim lagi dalam 24 jam ke depan
        await prisma.tamu.update({
          where: { id: tamu.id },
          data: { reminderTerakhirDikirim: waktuSekarang },
        });

        berhasil.push(`${formatIdEmail} (${tamu.namaTamu})`);
      } catch (emailError: any) {
        // Gagal kirim ke 1 tamu tidak menghentikan loop
        console.error(`Gagal kirim email ke ${tamu.email}:`, emailError.message);
        gagal.push(`${formatIdEmail} (${tamu.email})`);
      }
    }

    return NextResponse.json({
      message: "Cron selesai dijalankan.",
      totalDitemukan: tamuOverdue.length,
      berhasilDikirim: berhasil.length,
      gagal: gagal.length,
      detail: { berhasil, gagal },
    });
  } catch (error: any) {
    console.error("CRON REMINDER ERROR:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}