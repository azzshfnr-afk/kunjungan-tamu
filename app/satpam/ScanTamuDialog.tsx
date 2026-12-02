"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
    QrCode,
    ShieldCheck,
    ShieldX,
    Loader2,
    Keyboard,
    ArrowLeft,
    User,
} from "lucide-react";
import type { ModeGate } from "@/lib/gate-transisi";

const KameraWajah = dynamic(() => import("./KameraWajah"), { ssr: false });
const Scanner = dynamic(
    () => import("@yudiel/react-qr-scanner").then((m) => m.Scanner),
    {
        ssr: false,
        loading: () => (
            <div className="h-full w-full bg-black flex items-center justify-center text-white text-xs">
                Menyiapkan Kamera…
            </div>
        ),
    }
);

type DataTiket = {
    jenis: "ketua" | "anggota";
    tamuId: number;
    anggotaId?: number;
    nama: string;
    namaKetua?: string | null;
    instansi: string | null;
    email: string | null;
    nik: string | null;
    noTelp: string | null;
    tujuanKunjungan: string | null;
    karyawanDituju: string | null;
    karyawanId: string | null;
    departemen: string | null;
    gedungTujuan: string | null;
    tanggalKunjungan: string | null;
    waktuCheckIn: string | null;
    waktuCheckOut: string | null;
    fotoPath: string | null;
    tipeTamu: string | null;
};

type KaryawanOpsi = { id: number; nama: string; jabatan: string | null; departemen: { nama: string } | null };

type Hasil =
    | {
          ok: true;
          aksi: string;
          statusBaru: string;
          subPosisiBaru: string | null;
          gedungTerakhirBaru: string | null;
          skor: number | null;
      }
    | { ok: false; message: string };

/** Pemetaan aksi → kalimat bahasa Indonesia untuk dialog hasil. */
const LABEL_AKSI: Record<string, string> = {
    CHECKIN_UTAMA: "Check-in Gate Utama",
    CHECKOUT_UTAMA: "Check-out Gate Utama",
    CHECKIN_AREA: "Check-in Area",
    CHECKOUT_AREA: "Check-out Area",
    CHECKIN_LOBBY: "Check-in Lobby",
    CHECKOUT_LOBBY: "Check-out Lobby",
};

type Props = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    modeGate: ModeGate;
    gedung: string | null;
    /** Aksi petugas — dari tombol Scan Check-in (biru) / Scan Check-out (oranye). */
    aksiDipilih: "CHECKIN" | "CHECKOUT";
    /** Dipanggil setelah scan berhasil supaya dashboard refresh tabel. */
    onSukses?: () => void;
};

function formatJam(iso?: string | null) {
    if (!iso) return "-";
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "-";
    return d.toLocaleString("id-ID", {
        day: "2-digit", month: "short", year: "numeric",
        hour: "2-digit", minute: "2-digit",
        timeZone: "Asia/Jakarta",
    });
}

export default function ScanTamuDialog({
    open,
    onOpenChange,
    modeGate,
    gedung,
    aksiDipilih,
    onSukses,
}: Props) {
    // Langkah: 1 = QR, 2 = Konfirmasi data, 3 = Kamera wajah.
    const [langkah, setLangkah] = useState<1 | 2 | 3>(1);
    const [tiketToken, setTiketToken] = useState("");
    const [inputManual, setInputManual] = useState("");
    const [modeInput, setModeInput] = useState<"qr" | "manual">("qr");
    const [dataTiket, setDataTiket] = useState<DataTiket | null>(null);
    const [memuat, setMemuat] = useState(false);
    const [errorTiket, setErrorTiket] = useState<string | null>(null);
    const [memproses, setMemproses] = useState(false);
    const [hasil, setHasil] = useState<Hasil | null>(null);

    // Step 2 Gate Utama: pencarian & pilih karyawan dituju (penanggung jawab).
    const [daftarKaryawan, setDaftarKaryawan] = useState<KaryawanOpsi[]>([]);
    const [cariKaryawan, setCariKaryawan] = useState("");
    const [karyawanDipilih, setKaryawanDipilih] = useState<KaryawanOpsi | null>(null);

    useEffect(() => {
        if (!open) {
            setLangkah(1);
            setTiketToken("");
            setInputManual("");
            setModeInput("qr");
            setDataTiket(null);
            setMemuat(false);
            setErrorTiket(null);
            setMemproses(false);
            setHasil(null);
            setCariKaryawan("");
            setKaryawanDipilih(null);
        }
    }, [open]);

    // Ambil SEMUA karyawan aktif (lintas-departemen) saat butuh konfirmasi di
    // Gate Utama step 2. Dropdown searchable di sisi klien; pre-select otomatis
    // bila nama di pendaftaran (Tamu.karyawanDituju) MENGANDUNG kata yang cocok
    // DAN departemen karyawan sama dengan Dept. Tujuan tamu.
    useEffect(() => {
        if (!open || modeGate !== "UTAMA" || langkah !== 2 || !dataTiket) return;
        let batal = false;
        fetch("/api/karyawan")
            .then((r) => r.json())
            .then((d) => {
                if (batal || !d?.ok || !Array.isArray(d.data)) return;
                const list = (d.data as KaryawanOpsi[])
                    .slice()
                    .sort((a, b) => a.nama.localeCompare(b.nama));
                setDaftarKaryawan(list);
                const target = (dataTiket.karyawanDituju ?? "").trim().toLowerCase();
                const dept = (dataTiket.departemen ?? "").trim().toLowerCase();
                if (target && dept) {
                    const cocok = list.filter(
                        (k) =>
                            k.nama.trim().toLowerCase().includes(target) &&
                            (k.departemen?.nama ?? "").trim().toLowerCase() === dept
                    );
                    if (cocok.length === 1) {
                        setKaryawanDipilih(cocok[0]);
                        setCariKaryawan(cocok[0].nama);
                    }
                }
            })
            .catch(() => {});
        return () => { batal = true; };
    }, [open, modeGate, langkah, dataTiket]);

    useEffect(() => {
        if (!hasil) return;
        const t = setTimeout(() => {
            onOpenChange(false);
            if (hasil.ok) onSukses?.();
        }, hasil.ok ? 2500 : 3500);
        return () => clearTimeout(t);
    }, [hasil, onOpenChange, onSukses]);

    const ambilDataTiket = async (token: string) => {
        setMemuat(true);
        setErrorTiket(null);
        try {
            const res = await fetch(`/api/tiket/${encodeURIComponent(token)}`);
            const data = await res.json().catch(() => ({}));
            if (res.ok && data?.ok) {
                setDataTiket(data.data as DataTiket);
                setLangkah(2);
            } else {
                setErrorTiket(String(data?.message ?? "Tiket tidak ditemukan."));
            }
        } catch {
            setErrorTiket("Gagal memuat data tiket.");
        } finally {
            setMemuat(false);
        }
    };

    const kirim = async (foto: File) => {
        setMemproses(true);
        try {
            const fd = new FormData();
            fd.append("modeGate", modeGate);
            if (gedung) fd.append("gedung", gedung);
            fd.append("tiketToken", tiketToken);
            fd.append("wajah", foto);
            fd.append("aksiDipilih", aksiDipilih);
            // Hanya Gate Utama + Check-in yang mengirim karyawan terkonfirmasi.
            if (modeGate === "UTAMA" && aksiDipilih === "CHECKIN" && karyawanDipilih) {
                fd.append("karyawanKonfirmasiId", String(karyawanDipilih.id));
            }
            const res = await fetch("/api/gate/scan", { method: "POST", body: fd });
            const data = await res.json().catch(() => ({}));
            if (res.ok && data?.ok) {
                setHasil({
                    ok: true,
                    aksi: String(data.aksi ?? ""),
                    statusBaru: String(data.statusBaru ?? ""),
                    subPosisiBaru: (data.subPosisiBaru ?? null) as string | null,
                    gedungTerakhirBaru: (data.gedungTerakhirBaru ?? null) as string | null,
                    skor: (data.skor ?? null) as number | null,
                });
            } else {
                setHasil({
                    ok: false,
                    message: String(data?.message ?? "Scan ditolak oleh server."),
                });
            }
        } catch {
            setHasil({ ok: false, message: "Gagal menghubungi server. Coba lagi." });
        } finally {
            setMemproses(false);
        }
    };

    // ── Hasil akhir ──────────────────────────────────────────────────────────
    if (hasil) {
        const kalimat = hasil.ok ? (LABEL_AKSI[hasil.aksi] ?? hasil.aksi) : "";
        return (
            <Dialog open={open} onOpenChange={onOpenChange}>
                <DialogContent className="sm:max-w-sm">
                    <DialogHeader>
                        <DialogTitle className="sr-only">Hasil Scan</DialogTitle>
                    </DialogHeader>
                    {hasil.ok ? (
                        <div className="flex flex-col items-center gap-2 py-6 text-center">
                            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-green-100">
                                <ShieldCheck className="h-7 w-7 text-green-600" />
                            </div>
                            <p className="text-lg font-bold text-green-700">Berhasil</p>
                            <p className="text-sm font-medium text-slate-800">{kalimat}</p>
                            <p className="text-xs text-slate-500">Status baru: {hasil.statusBaru}</p>
                            {hasil.skor !== null && (
                                <p className="text-[11px] text-slate-400">Skor wajah: {hasil.skor.toFixed(3)}</p>
                            )}
                        </div>
                    ) : (
                        <div className="flex flex-col items-center gap-2 py-6 text-center">
                            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-red-100">
                                <ShieldX className="h-7 w-7 text-red-600" />
                            </div>
                            <p className="text-lg font-bold text-red-700">Scan Ditolak</p>
                            <p className="text-sm text-slate-700 max-w-xs">{hasil.message}</p>
                        </div>
                    )}
                </DialogContent>
            </Dialog>
        );
    }

    const judul = modeGate === "UTAMA"
        ? `Gate Utama — ${aksiDipilih === "CHECKIN" ? "Check-in" : "Check-out"}`
        : `${modeGate === "AREA" ? "Area" : "Lobby"} ${gedung ?? ""} — ${aksiDipilih === "CHECKIN" ? "Check-in" : "Check-out"}`;

    const totalLangkah = 3;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-md p-0 overflow-hidden">
                <div className="bg-slate-50 px-6 py-4 border-b">
                    <DialogHeader>
                        <DialogTitle className="text-base font-semibold">{judul}</DialogTitle>
                    </DialogHeader>
                    <p className="mt-0.5 text-xs text-slate-500">
                        Langkah {langkah} dari {totalLangkah} — {langkah === 1 ? "Scan QR tiket" : langkah === 2 ? "Konfirmasi data tamu" : "Verifikasi wajah"}
                    </p>
                </div>

                <div className="p-6">
                    {/* ── Langkah 1: QR ──────────────────────────────────── */}
                    {langkah === 1 && (
                        <div className="space-y-3">
                            {errorTiket && (
                                <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">{errorTiket}</div>
                            )}
                            {modeInput === "qr" ? (
                                <>
                                    <div className="aspect-square bg-black rounded-xl overflow-hidden border mx-auto max-w-[280px]">
                                        <Scanner
                                            onScan={(result) => {
                                                if (!result || memuat) return;
                                                let raw = "";
                                                if (typeof result === "string") raw = result;
                                                else if (Array.isArray(result) && result.length > 0) {
                                                    const r = result[0] as { rawValue?: string; text?: string };
                                                    raw = r?.rawValue ?? r?.text ?? "";
                                                }
                                                raw = raw.trim();
                                                if (!raw) return;
                                                setTiketToken(raw);
                                                // Kamera QR berhenti otomatis ketika Scanner unmount
                                                // di render berikutnya (langkah berubah ke 2).
                                                void ambilDataTiket(raw);
                                            }}
                                        />
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => setModeInput("manual")}
                                        className="w-full text-center text-xs text-slate-500 hover:text-slate-700 inline-flex items-center justify-center gap-1.5"
                                    >
                                        <Keyboard className="h-3.5 w-3.5" /> Input token manual
                                    </button>
                                </>
                            ) : (
                                <div className="space-y-3">
                                    <label className="text-xs font-semibold text-slate-600">Token tiket</label>
                                    <Input
                                        placeholder="Tempel/ketik token tiket di sini…"
                                        value={inputManual}
                                        onChange={(e) => setInputManual(e.target.value)}
                                        autoFocus
                                    />
                                    <div className="flex gap-2">
                                        <Button
                                            variant="outline"
                                            className="flex-1"
                                            onClick={() => setModeInput("qr")}
                                        >
                                            <ArrowLeft className="mr-1.5 h-4 w-4" /> Pakai kamera
                                        </Button>
                                        <Button
                                            className="flex-1 bg-blue-600 hover:bg-blue-700 text-white"
                                            disabled={!inputManual.trim() || memuat}
                                            onClick={() => {
                                                const t = inputManual.trim();
                                                setTiketToken(t);
                                                void ambilDataTiket(t);
                                            }}
                                        >
                                            Lanjut
                                        </Button>
                                    </div>
                                </div>
                            )}
                            {memuat && (
                                <div className="flex items-center justify-center gap-2 text-xs text-slate-500">
                                    <Loader2 className="h-4 w-4 animate-spin" /> Memuat data tiket…
                                </div>
                            )}
                        </div>
                    )}

                    {/* ── Langkah 2: Konfirmasi data tamu ──────────────────── */}
                    {langkah === 2 && dataTiket && (
                        <div className="space-y-3">
                            {/* Kartu detail + foto wajah */}
                            <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-3">
                                <div className="h-24 w-24 rounded-lg bg-slate-100 overflow-hidden flex items-center justify-center shrink-0">
                                    {dataTiket.fotoPath ? (
                                        // eslint-disable-next-line @next/next/no-img-element
                                        <img
                                            src={`/api/berkas/${dataTiket.fotoPath}`}
                                            alt={dataTiket.nama}
                                            className="h-full w-full object-cover"
                                        />
                                    ) : (
                                        <User className="h-10 w-10 text-slate-400" />
                                    )}
                                </div>
                                <div className="min-w-0 flex-1 text-xs space-y-1">
                                    <div className="flex justify-between gap-2"><span className="text-slate-500">ID Tamu</span><span className="font-medium text-slate-800 text-right">PKC-{String(dataTiket.tamuId).padStart(4, "0")}</span></div>
                                    <div className="flex justify-between gap-2"><span className="text-slate-500">Nama Lengkap</span><span className="font-semibold text-slate-900 text-right">{dataTiket.nama}</span></div>
                                    {dataTiket.jenis === "anggota" && dataTiket.namaKetua && (
                                        <div className="flex justify-between gap-2"><span className="text-slate-500">Rombongan</span><span className="font-medium text-slate-700 text-right">{dataTiket.namaKetua}</span></div>
                                    )}
                                    <div className="flex justify-between gap-2"><span className="text-slate-500">Instansi/Asal</span><span className="font-medium text-slate-800 text-right truncate">{dataTiket.instansi ?? "-"}</span></div>
                                </div>
                            </div>

                            <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs space-y-1.5">
                                <div className="flex justify-between gap-2"><span className="text-slate-500 shrink-0">Email</span><span className="font-medium text-slate-800 text-right truncate">{dataTiket.email ?? "-"}</span></div>
                                <div className="flex justify-between gap-2"><span className="text-slate-500 shrink-0">NIK</span><span className="font-medium text-slate-800 text-right font-mono">{dataTiket.nik ?? "-"}</span></div>
                                <div className="flex justify-between gap-2"><span className="text-slate-500 shrink-0">No. Handphone</span><span className="font-medium text-slate-800 text-right">{dataTiket.noTelp ?? "-"}</span></div>
                                <div className="flex justify-between gap-2"><span className="text-slate-500 shrink-0">Tujuan</span><span className="font-medium text-slate-800 text-right">{dataTiket.tujuanKunjungan ?? "-"}</span></div>
                                <div className="flex justify-between gap-2"><span className="text-slate-500 shrink-0">Karyawan Dituju</span><span className="font-medium text-slate-800 text-right">{dataTiket.karyawanDituju ?? "-"}</span></div>
                                <div className="flex justify-between gap-2"><span className="text-slate-500 shrink-0">Dept. Tujuan</span><span className="font-medium text-slate-800 text-right">{dataTiket.departemen ?? "-"}</span></div>
                                <div className="flex justify-between gap-2"><span className="text-slate-500 shrink-0">Waktu Kunjungan</span><span className="font-medium text-slate-800 text-right" suppressHydrationWarning>{formatJam(dataTiket.waktuCheckIn)} s/d {formatJam(dataTiket.waktuCheckOut)}</span></div>
                            </div>

                            {/* Section Konfirmasi Karyawan — HANYA Gate Utama saat Check-in */}
                            {modeGate === "UTAMA" && aksiDipilih === "CHECKIN" && (
                                <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-3 space-y-2">
                                    <p className="text-xs font-semibold text-blue-700">Konfirmasi Karyawan Tujuan</p>
                                    <p className="text-[11px] text-slate-600">
                                        Konfirmasi ulang karyawan tujuan sesuai dengan departemen tujuan tamu.
                                    </p>
                                    <Input
                                        placeholder="Cari karyawan (nama atau departemen)…"
                                        value={cariKaryawan}
                                        onChange={(e) => { setCariKaryawan(e.target.value); setKaryawanDipilih(null); }}
                                    />
                                    {!karyawanDipilih && (() => {
                                        const q = cariKaryawan.trim().toLowerCase();
                                        const hasil = daftarKaryawan.filter((k) => {
                                            if (!q) return true;
                                            const nama = k.nama.toLowerCase();
                                            const dep = (k.departemen?.nama ?? "").toLowerCase();
                                            return nama.includes(q) || dep.includes(q);
                                        });
                                        return (
                                            <div className="max-h-48 overflow-y-auto rounded-md border border-slate-200 bg-white text-xs">
                                                {hasil.slice(0, 50).map((k) => (
                                                    <button
                                                        key={k.id}
                                                        type="button"
                                                        onClick={() => { setKaryawanDipilih(k); setCariKaryawan(k.nama); }}
                                                        className="block w-full px-3 py-1.5 text-left hover:bg-blue-50"
                                                    >
                                                        <span className="font-medium text-slate-800">{k.nama}</span>
                                                        <span className="mx-1 text-slate-400">-</span>
                                                        <span className="text-slate-600">{k.departemen?.nama ?? "—"}</span>
                                                    </button>
                                                ))}
                                                {hasil.length === 0 && (
                                                    <p className="px-3 py-1.5 text-slate-400">Tidak ditemukan.</p>
                                                )}
                                            </div>
                                        );
                                    })()}

                                    {karyawanDipilih && (
                                        <div className="rounded-lg border border-blue-300 bg-white p-2.5">
                                            <p className="text-[10px] font-bold uppercase tracking-wider text-blue-700">Data Karyawan Terpilih</p>
                                            <div className="mt-1 text-xs space-y-0.5">
                                                <div className="flex justify-between"><span className="text-slate-500">Nama</span><span className="font-semibold text-slate-800">{karyawanDipilih.nama}</span></div>
                                                <div className="flex justify-between"><span className="text-slate-500">Departemen</span><span className="font-medium text-slate-700">{karyawanDipilih.departemen?.nama ?? "-"}</span></div>
                                                <div className="flex justify-between"><span className="text-slate-500">ID Karyawan</span><span className="font-mono text-slate-700">PKC-{String(karyawanDipilih.id).padStart(3, "0")}</span></div>
                                            </div>
                                            <p className="mt-1.5 text-[10px] italic text-slate-500">
                                                Data ini akan otomatis tercatat sebagai penanggung jawab kunjungan.
                                            </p>
                                        </div>
                                    )}
                                </div>
                            )}

                            <div className="flex gap-2 pt-1">
                                <Button variant="outline" className="flex-1" onClick={() => setLangkah(1)}>
                                    <ArrowLeft className="mr-1.5 h-4 w-4" /> Sebelumnya
                                </Button>
                                <Button
                                    className="flex-1 bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-60"
                                    disabled={modeGate === "UTAMA" && aksiDipilih === "CHECKIN" && !karyawanDipilih}
                                    onClick={() => setLangkah(3)}
                                >
                                    Lanjut ke Verifikasi Wajah
                                </Button>
                            </div>
                        </div>
                    )}

                    {/* ── Langkah 3: Kamera wajah ────────────────────────── */}
                    {langkah === 3 && (
                        <div className="space-y-3">
                            <p className="text-[11px] text-slate-500 text-center">
                                Arahkan wajah tamu ke kamera, lalu tekan Ambil Foto.
                            </p>
                            <KameraWajah
                                disabled={memproses}
                                onCapture={(file) => { void kirim(file); }}
                            />
                            {memproses && (
                                <div className="flex items-center justify-center gap-2 text-xs text-slate-500">
                                    <Loader2 className="h-4 w-4 animate-spin" /> Memverifikasi…
                                </div>
                            )}
                            <Button
                                variant="outline"
                                className="w-full"
                                disabled={memproses}
                                onClick={() => setLangkah(2)}
                            >
                                <ArrowLeft className="mr-1.5 h-4 w-4" /> Kembali ke data tamu
                            </Button>
                        </div>
                    )}
                </div>

                <div className="flex items-center gap-2 bg-slate-50 px-6 py-3 border-t text-[11px] text-slate-500">
                    <QrCode className="h-3.5 w-3.5" />
                    Mode: {modeGate === "UTAMA" ? "Gate Utama" : `${modeGate === "AREA" ? "Area" : "Lobby"} Gedung ${gedung ?? "—"}`} · Aksi: {aksiDipilih}
                </div>
            </DialogContent>
        </Dialog>
    );
}
