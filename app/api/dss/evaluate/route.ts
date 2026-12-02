/**
 * POST /api/dss/evaluate — rekomendasi keputusan kunjungan (TOPSIS).
 *
 * Route ini TIDAK menghitung TOPSIS. Tugasnya menurunkan nilai kriteria dari
 * database, mengirimnya ke AI service, lalu menyimpan skor beserta rinciannya.
 * Perhitungan tetap di satu tempat (ai-service) supaya bobot dan rumus yang
 * dipakai sistem persis sama dengan yang diuji di Bab IV.
 *
 * Yang dikembalikan adalah REKOMENDASI. Keputusan akhir disimpan di kolom
 * terpisah (`EvaluasiDss.keputusanKaryawan`) dan hanya bisa diisi lewat
 * PATCH /api/tamu oleh karyawan.
 *
 * ⚠️  NILAI KRITERIA DI BAWAH HARUS DISELARASKAN DENGAN BAB III ANDA.
 *     Fungsi `turunkanKriteria()` adalah penerjemah dari data sistem ke
 *     kriteria penelitian Anda. Nama kunci di sini wajib sama dengan nama
 *     kunci pada KRITERIA di ai-service/main.py — kalau tidak, bobot akan
 *     menempel pada kriteria yang salah tanpa pesan error apa pun.
 */

import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { skorDss, AiServiceError, type KandidatDss } from "@/lib/ai-client";
import { pastikanBerwenang, responsError } from "@/lib/auth-guard";
import { validasiNik } from "@/lib/nik";
import { bacaKonfigAngka } from "@/lib/konfigurasi";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RekomendasiDss = "DISARANKAN" | "PERTIMBANGKAN" | "TIDAK_DISARANKAN";

/**
 * Tentukan badge rekomendasi dari SKOR TOPSIS MENTAH memakai ambang yang
 * dikelola super admin di DB (dss_ambang_*). Keputusan klasifikasi sengaja
 * dibuat di sini (sisi Next), BUKAN di ai-service, supaya ambang yang diubah
 * di Pengaturan langsung berlaku tanpa restart ai-service — sementara skoring
 * TOPSIS di ai-service tetap tak tersentuh (paritas terjaga).
 */
function badgeDariSkor(
  skor: number,
  ambangDisarankan: number,
  ambangPertimbangkan: number
): RekomendasiDss {
  if (skor >= ambangDisarankan) return "DISARANKAN";
  if (skor >= ambangPertimbangkan) return "PERTIMBANGKAN";
  return "TIDAK_DISARANKAN";
}

/**
 * Area — tingkat risiko lokasi yang dikunjungi (kriteria COST, skala 1–5).
 * Dipetakan dari departemen tujuan. Sejajarkan dengan klasifikasi K3 resmi
 * dan pemetaan_departemen_area di ai-service/config/model_topsis.json.
 * Kunci di sini mengikuti daftar departemen pada form registrasi.
 */
const PEMETAAN_AREA: Record<string, number> = {
  "Departemen Produksi": 5,
  "Departemen Pemeliharaan": 4,
  "Departemen Logistik": 3,
  "Departemen K3 & Lingkungan": 3,
  "Departemen Riset & Pengembangan": 2,
  "Departemen IT": 2,
  "Departemen SDM": 1,
  "Departemen Keuangan": 1,
  "Departemen Pemasaran": 1,
  "Departemen Hukum & Kepatuhan": 1,
};
const AREA_DEFAULT = 3; // departemen tak dikenal → risiko menengah (konservatif)

/**
 * Host — kedudukan pihak yang dikunjungi sebagai penjamin (benefit, 1–5).
 * Belum ada data level karyawan di skema, jadi sementara bernilai tetap.
 * Catat di Bab III sebagai nilai default; ganti bila data jabatan tersedia.
 */
const HOST_DEFAULT = 3;

export async function POST(request: Request) {
  try {
    await pastikanBerwenang(request, ["KARYAWAN", "ADMIN"]);

    const body = await request.json().catch(() => ({}));
    const idTamuMentah = (body as { idTamu?: unknown }).idTamu;
    const idDaftarMentah = (body as { idTamuDaftar?: unknown }).idTamuDaftar;

    // Mendukung dua pemakaian: satu reservasi, atau sekumpulan reservasi yang
    // diperingkat bersama (mis. beberapa permintaan ke gedung produksi di hari
    // yang sama).
    let idDaftar: number[];
    if (Array.isArray(idDaftarMentah)) {
      idDaftar = idDaftarMentah.map(Number).filter((n) => Number.isInteger(n) && n > 0);
    } else if (idTamuMentah !== undefined) {
      const n = Number(idTamuMentah);
      idDaftar = Number.isInteger(n) && n > 0 ? [n] : [];
    } else {
      idDaftar = [];
    }

    if (idDaftar.length === 0) {
      return NextResponse.json(
        { ok: false, message: "Sertakan idTamu (satu) atau idTamuDaftar (array)." },
        { status: 400 }
      );
    }

    // ── Ambil data yang dibutuhkan untuk menurunkan kriteria ──
    const daftarTamu = await prisma.tamu.findMany({
      where: { id: { in: idDaftar } },
      select: {
        id: true,
        namaTamu: true,
        nik: true,
        email: true,
        noTelp: true,
        asalInstansi: true,
        tujuanKunjungan: true,
        gedungTujuan: true,
        departemen: true,
        tanggalKunjungan: true,
        waktuCheckIn: true,
        waktuCheckOut: true,
        identitasTamuId: true,
        ktpPath: true,
        selfiePath: true,
        anggotaRombongan: { select: { id: true } },
        identitasTamu: {
          select: {
            id: true,
            wajah: { where: { aktif: true }, select: { id: true, kualitas: true } },
          },
        },
      },
    });

    if (daftarTamu.length === 0) {
      return NextResponse.json({ ok: false, message: "Data tamu tidak ditemukan." }, { status: 404 });
    }

    // Riwayat kepatuhan per identitas, diambil sekali untuk semua kandidat.
    const idIdentitas = daftarTamu
      .map((t) => t.identitasTamuId)
      .filter((v): v is number => v !== null);

    const riwayat = idIdentitas.length
      ? await prisma.tamu.groupBy({
          by: ["identitasTamuId", "statusAkses"],
          where: { identitasTamuId: { in: idIdentitas }, id: { notIn: idDaftar } },
          _count: { _all: true },
        })
      : [];

    const rekapRiwayat = new Map<number, { selesai: number; tidakCheckout: number }>();
    for (const baris of riwayat) {
      if (baris.identitasTamuId === null) continue;
      const kini = rekapRiwayat.get(baris.identitasTamuId) ?? { selesai: 0, tidakCheckout: 0 };
      if (baris.statusAkses === "SELESAI") {
        kini.selesai += baris._count._all;
      } else if (
        ["DI_KAWASAN", "DI_AREA_GEDUNG", "DI_LOBBY", "BERTEMU_KARYAWAN"].includes(
          baris.statusAkses
        )
      ) {
        // Kunjungan lampau yang tidak pernah check-out — indikasi ketidakpatuhan
        // prosedur, bukan sekadar data kotor.
        kini.tidakCheckout += baris._count._all;
      }
      rekapRiwayat.set(baris.identitasTamuId, kini);
    }

    const kandidat: KandidatDss[] = daftarTamu.map((t) => ({
      id: String(t.id),
      kriteria: turunkanKriteria(t, rekapRiwayat.get(t.identitasTamuId ?? -1)),
    }));

    // ── Panggil AI service ──
    let hasil;
    try {
      hasil = await skorDss({ kandidat });
    } catch (e) {
      if (e instanceof AiServiceError) {
        console.error("[dss:evaluate] AI service gagal:", e.kode, e.message);
        return NextResponse.json(
          {
            ok: false,
            kode: "AI_TIDAK_TERSEDIA",
            message:
              "Layanan rekomendasi tidak tersedia. Keputusan tetap dapat diambil manual oleh karyawan.",
          },
          { status: 503 }
        );
      }
      throw e;
    }

    // ── Ambang badge dari DB (dikelola super admin, berlaku live) ──
    const [ambangDisarankan, ambangPertimbangkan] = await Promise.all([
      bacaKonfigAngka("dss_ambang_disarankan", 0.6),
      bacaKonfigAngka("dss_ambang_pertimbangkan", 0.4),
    ]);

    // ── Simpan rekomendasi (bukan keputusan) ──
    // Skor TOPSIS mentah (h.skor) berasal dari ai-service; badge rekomendasi
    // ditentukan di sini dari ambang DB, bukan dari h.rekomendasi ai-service.
    const disimpan = await Promise.all(
      hasil.hasil.map(async (h) => {
        const tamuId = Number(h.id);
        const rekomendasi = badgeDariSkor(h.skor, ambangDisarankan, ambangPertimbangkan);
        const rekaman = await prisma.evaluasiDss.create({
          data: {
            tamuId,
            metode: hasil.metode,
            skor: h.skor,
            peringkat: h.peringkat,
            rekomendasi,
            detailKriteria: h.detail as object,
            bobotVersi: hasil.bobotVersi,
          },
          select: { id: true },
        });
        return {
          evaluasiId: rekaman.id,
          tamuId,
          namaTamu: daftarTamu.find((t) => t.id === tamuId)?.namaTamu ?? null,
          skor: h.skor,
          peringkat: h.peringkat,
          rekomendasi,
          detail: h.detail,
        };
      })
    );

    return NextResponse.json({
      ok: true,
      metode: hasil.metode,
      bobotVersi: hasil.bobotVersi,
      /** Ditegaskan di payload agar UI tidak pernah menampilkannya sebagai keputusan. */
      catatan:
        "Nilai ini adalah rekomendasi sistem. Keputusan akhir menyetujui atau menolak kunjungan tetap pada karyawan yang dituju.",
      hasil: disimpan,
      latencyMs: hasil.latencyMs,
    });
  } catch (e) {
    return responsError(e);
  }
}

/**
 * Terjemahkan satu baris kunjungan menjadi nilai kriteria TOPSIS.
 *
 * Semua nilai dikembalikan dalam skala angka apa adanya — normalisasi adalah
 * tugas TOPSIS di ai-service. Arah tiap kriteria (benefit atau cost)
 * ditetapkan di konfigurasi bobot, bukan di sini.
 */
function turunkanKriteria(
  t: {
    nik: string | null;
    email: string | null;
    noTelp: string | null;
    asalInstansi: string | null;
    tujuanKunjungan: string | null;
    gedungTujuan: string | null;
    departemen: string | null;
    tanggalKunjungan: Date | null;
    waktuCheckIn: Date | null;
    waktuCheckOut: Date | null;
    ktpPath: string | null;
    selfiePath: string | null;
    anggotaRombongan: Array<{ id: number }>;
    identitasTamu: { wajah: Array<{ id: number; kualitas: number | null }> } | null;
  },
  riwayat: { selesai: number; tidakCheckout: number } | undefined
): Record<string, number> {
  // ── Kelengkapan & keabsahan data (benefit) ──
  // Dihitung dari apa yang benar-benar ada di sistem, bukan dari klaim tamu.
  const butirKelengkapan = [
    Boolean(t.nik && validasiNik(t.nik).valid),
    Boolean(t.email),
    Boolean(t.noTelp),
    Boolean(t.asalInstansi),
    Boolean((t.tujuanKunjungan ?? "").trim().length >= 10),
    Boolean(t.ktpPath),
    Boolean(t.identitasTamu?.wajah.length),
  ];
  const kelengkapan = butirKelengkapan.filter(Boolean).length; // 0–7

  // ── Area — risiko lokasi tujuan (cost, 1–5) ──
  const area = PEMETAAN_AREA[t.departemen ?? ""] ?? AREA_DEFAULT;

  // ── Rekam jejak — riwayat kepatuhan tamu (benefit, 1–5) ──
  // Mulai 3 (netral untuk tamu baru), naik tiap kunjungan selesai, turun tiap
  // riwayat tidak check-out, dibatasi 1–5.
  const selesai = riwayat?.selesai ?? 0;
  const tidakCheckout = riwayat?.tidakCheckout ?? 0;
  const rekamJejak = Math.max(1, Math.min(5, 3 + Math.min(2, selesai) - Math.min(2, tidakCheckout)));

  // ── Host — kedudukan penjamin (benefit, 1–5). Default; lihat catatan konstanta. ──
  return {
    area,
    kelengkapan,
    rekam_jejak: rekamJejak,
    host: HOST_DEFAULT,
  };
}

/**
 * GET /api/dss/evaluate?idTamu=123 — riwayat evaluasi satu kunjungan,
 * untuk ditampilkan di panel persetujuan karyawan.
 */
export async function GET(request: Request) {
  try {
    await pastikanBerwenang(request, ["KARYAWAN", "ADMIN"]);

    const { searchParams } = new URL(request.url);
    const idTamu = Number(searchParams.get("idTamu"));
    if (!Number.isInteger(idTamu) || idTamu <= 0) {
      return NextResponse.json({ ok: false, message: "Parameter idTamu tidak valid." }, { status: 400 });
    }

    const daftar = await prisma.evaluasiDss.findMany({
      where: { tamuId: idTamu },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ ok: true, data: daftar });
  } catch (e) {
    return responsError(e);
  }
}
