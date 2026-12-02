"use client";

import { useState, useEffect } from "react";
import { Navbar } from "@/components/Navbar";
import KameraSelfie from "@/components/KameraSelfie";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import type { ChangeEvent, ReactNode } from "react";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogFooter,
} from "@/components/ui/dialog";
import { QRCodeSVG } from "qrcode.react";
import {
    Calendar,
    Clock,
    User,
    Users,
    Building2,
    Check,
    AlertTriangle,
    Camera,
    IdCard,
    Send,
    Pencil,
    X,
} from "lucide-react";


const fileTypes = ["JPG", "PNG", "JPEG"];
/** Batas ukuran Surat Tugas (10 MB). Mudah diubah bila kebijakan berubah. */
const MAKS_SURAT_TUGAS = 10 * 1024 * 1024;
const MIME_SURAT_TUGAS = [
    "application/pdf",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
];
const EXT_SURAT_TUGAS = [".pdf", ".doc", ".docx"];

/**
 * Deteksi orientasi gambar. Mengembalikan true bila PORTRAIT (tinggi > lebar),
 * dipakai untuk memblokir unggahan KTP yang tegak. Bila gambar gagal dimuat,
 * dianggap tidak portrait (false) agar tidak memblokir karena alasan teknis.
 */
function cekFotoPortrait(file: File): Promise<boolean> {
    return new Promise((resolve) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
            const portrait = img.naturalHeight > img.naturalWidth;
            URL.revokeObjectURL(url);
            resolve(portrait);
        };
        img.onerror = () => {
            URL.revokeObjectURL(url);
            resolve(false);
        };
        img.src = url;
    });
}

type UploadAreaProps = {
    name: string;
    children: ReactNode;
    onFileChange: (file: File) => void;
};

function UploadArea({
    name,
    children,
    onFileChange,
}: UploadAreaProps) {

    const handleInputChange = (
        event: ChangeEvent<HTMLInputElement>
    ) => {
        const file = event.currentTarget.files?.[0];

        if (!file) return;

        const allowedTypes = [
            "image/jpeg",
            "image/png",
        ];

        if (!allowedTypes.includes(file.type)) {
            alert("Format file harus JPG, JPEG, atau PNG.");
            event.currentTarget.value = "";
            return;
        }

        onFileChange(file);

        // Agar file yang sama bisa dipilih kembali
        event.currentTarget.value = "";
    };

    return (
        <label
            htmlFor={name}
            className="block cursor-pointer"
        >
            <input
                id={name}
                name={name}
                type="file"
                accept="image/jpeg,image/png,.jpg,.jpeg,.png"
                className="sr-only"
                onChange={handleInputChange}
            />

            {children}
        </label>
    );
}

// Daftar departemen (ganti dengan data dari API bila sudah tersedia)
const DAFTAR_DEPARTEMEN = [
    "Departemen Produksi",
    "Departemen Pemeliharaan",
    "Departemen K3 & Lingkungan",
    "Departemen SDM",
    "Departemen Keuangan",
    "Departemen Pemasaran",
    "Departemen Logistik",
    "Departemen IT",
    "Departemen Hukum & Kepatuhan",
    "Departemen Riset & Pengembangan",
];

// ── Validasi turunan (hanya untuk indikator UI, bukan memblokir ketikan) ──
const cekEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const cekTelp = (v: string) => /^\d{10,13}$/.test(v);
const cekNik = (v: string) => /^\d{16}$/.test(v);

// ── Komponen kecil yang dipakai ulang ──
function VerifBadge({
    tone,
    children,
}: {
    tone: "success" | "pending" | "error";
    children: React.ReactNode;
}) {
    const map = {
        success: "bg-green-100 text-green-700",
        pending: "bg-yellow-100 text-yellow-800",
        error: "bg-red-100 text-red-600",
    };
    const icon = {
        success: <Check className="w-3 h-3" />,
        pending: <Clock className="w-3 h-3" />,
        error: <X className="w-3 h-3" />,
    };
    return (
        <span
            className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-full ${map[tone]}`}
        >
            {icon[tone]}
            {children}
        </span>
    );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
    return (
        <div className="flex items-center gap-3 text-[11px] font-bold uppercase tracking-wider text-gray-400 mb-3 mt-1">
            <span className="whitespace-nowrap">{children}</span>
            <span className="flex-1 h-px bg-gray-200" />
        </div>
    );
}

function PanduanK3({
    open,
    onOpenChange,
    onAgree,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onAgree: () => void;
}) {
    const daftarAturan = [
        { icon: "🦺", judul: "Alat Pelindung Diri (APD)", isi: "Tamu wajib menggunakan APD yang disediakan (helm, rompi, dan sepatu safety) saat memasuki area produksi." },
        { icon: "🚭", judul: "Dilarang Merokok", isi: "Dilarang keras merokok di seluruh area pabrik kecuali di tempat yang telah ditentukan." },
        { icon: "📵", judul: "Pembatasan Perangkat Elektronik", isi: "Penggunaan kamera dan perekam tanpa izin dilarang. Ponsel hanya boleh digunakan di area yang diizinkan." },
        { icon: "🚶", judul: "Ikuti Jalur yang Ditentukan", isi: "Tamu wajib mengikuti jalur pejalan kaki yang telah ditandai dan tidak memasuki area terlarang." },
        { icon: "🆘", judul: "Prosedur Darurat", isi: "Jika terjadi keadaan darurat, segera ikuti instruksi petugas dan menuju titik kumpul terdekat." },
        { icon: "🔒", judul: "Kerahasiaan Informasi", isi: "Segala informasi yang diperoleh selama kunjungan bersifat rahasia dan tidak boleh disebarluaskan." },
    ];

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-[600px] p-0 overflow-hidden gap-0">
                <DialogHeader className="p-6 bg-gradient-to-br from-green-800 to-green-600 text-white text-center">
                    <div className="w-12 h-12 rounded-xl bg-white/15 flex items-center justify-center mx-auto mb-2">
                        <AlertTriangle className="w-7 h-7 text-white" />
                    </div>
                    <DialogTitle className="text-xl font-bold mb-1 text-center text-white">
                        Panduan K3
                    </DialogTitle>
                    <p className="text-sm opacity-90 text-center">
                        Keselamatan &amp; Kesehatan Kerja — PT Pupuk Kujang
                    </p>
                </DialogHeader>
                <div className="p-6 overflow-y-auto max-h-[50vh] space-y-3 bg-gray-50">
                    {daftarAturan.map((aturan, index) => (
                        <div
                            key={index}
                            className="flex gap-4 p-4 rounded-xl bg-white border border-gray-200 shadow-sm"
                        >
                            <div className="text-2xl shrink-0">{aturan.icon}</div>
                            <div>
                                <strong className="text-sm text-gray-900 block mb-1">
                                    {aturan.judul}
                                </strong>
                                <p className="text-xs text-gray-600 leading-relaxed">{aturan.isi}</p>
                            </div>
                        </div>
                    ))}
                </div>
                <DialogFooter className="p-5 bg-white border-t border-gray-200 flex justify-end gap-3 sm:justify-end">
                    <Button variant="outline" onClick={() => onOpenChange(false)}>
                        Tutup
                    </Button>
                    <Button
                        className="bg-green-600 text-white hover:bg-green-700 shadow-md"
                        onClick={onAgree}
                    >
                        <Check className="w-4 h-4 mr-1" />
                        Setuju &amp; Lanjutkan
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

function KomponenStep({ posisiHalaman }: { posisiHalaman: number }) {
    const namaStep = ["Data Tamu", "Detail Kunjungan", "Konfirmasi"];
    return (
        <div className="flex px-8 pt-7 pb-6 border-b border-gray-100">
            {namaStep.map((nama, index) => {
                const nomorStep = index + 1;
                const sudahSelesai = posisiHalaman > nomorStep;
                const sedangAktif = posisiHalaman === nomorStep;
                return (
                    <div key={index} className="flex-1 flex flex-col items-center gap-2 relative">
                        {index < namaStep.length - 1 && (
                            <div
                                className={`absolute top-4 left-[50%] w-full h-0.5 z-0 transition-colors duration-300 ${sudahSelesai ? "bg-green-600" : "bg-gray-200"}`}
                            />
                        )}
                        <div
                            className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold relative z-10 transition-all duration-300
                                ${sudahSelesai ? "bg-green-800 text-white" : sedangAktif ? "bg-green-600 text-white shadow-[0_0_0_4px_#dcfce7]" : "bg-gray-200 text-gray-500"}`}
                        >
                            {sudahSelesai ? "✓" : nomorStep}
                        </div>
                        <span
                            className={`text-xs text-center transition-colors duration-300 ${sedangAktif ? "font-semibold text-green-600" : "font-medium text-gray-500"}`}
                        >
                            {nama}
                        </span>
                    </div>
                );
            })}
        </div>
    );
}

// Baris data pada kartu konfirmasi (mendukung badge & status "belum diisi")
function BarisKonfirmasi({
    label,
    nilai,
    kosong,
    badge,
}: {
    label: string;
    nilai?: React.ReactNode;
    kosong?: boolean;
    badge?: React.ReactNode;
}) {
    return (
        <div className="flex justify-between items-start gap-4 text-sm py-3 border-b border-gray-100 last:border-0">
            <span className="text-gray-500 shrink-0">{label}</span>
            <span className="font-semibold text-right text-gray-800 min-w-0 break-words flex flex-col items-end gap-1.5">
                {kosong ? (
                    <span className="inline-flex items-center text-[11px] font-bold text-red-600 bg-red-50 px-2.5 py-1 rounded-full">
                        Belum diisi
                    </span>
                ) : (
                    <>
                        {nilai !== undefined && nilai !== "" ? nilai : "-"}
                        {badge}
                    </>
                )}
            </span>
        </div>
    );
}

// Kartu konfirmasi dengan header + tombol "Ubah"
function KartuReview({
    icon,
    judul,
    onUbah,
    children,
}: {
    icon: React.ReactNode;
    judul: string;
    onUbah: () => void;
    children: React.ReactNode;
}) {
    return (
        <div className="border border-gray-200 rounded-2xl overflow-hidden bg-white mb-4">
            <div className="flex items-center justify-between gap-3 px-5 py-3 bg-green-50 border-b border-gray-100">
                <h3 className="text-sm font-bold text-green-700 flex items-center gap-2">
                    {icon}
                    {judul}
                </h3>
                <button
                    type="button"
                    onClick={onUbah}
                    className="flex items-center gap-1.5 bg-white border border-gray-200 rounded-lg px-3 py-1.5 text-xs font-semibold text-gray-700 hover:border-green-600 hover:text-green-700 transition-colors shrink-0"
                >
                    <Pencil className="w-3 h-3" />
                    Ubah
                </button>
            </div>
            <div className="px-5 py-1">{children}</div>
        </div>
    );
}

// ── Util tanggal & durasi ──
function formatTanggal(d: string) {
    if (!d) return "-";
    try {
        return new Date(`${d}T00:00`).toLocaleDateString("id-ID", {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric",
        });
    } catch {
        return d;
    }
}
function hitungDurasi(tglIn: string, jamIn: string, tglOut: string, jamOut: string) {
    if (!tglIn || !jamIn || !tglOut || !jamOut) return null;
    const a = new Date(`${tglIn}T${jamIn}`);
    const b = new Date(`${tglOut}T${jamOut}`);
    if (!(b > a)) return null;
    const menit = Math.round((b.getTime() - a.getTime()) / 60000);
    const hari = Math.floor(menit / 1440);
    const jam = Math.floor((menit % 1440) / 60);
    const mnt = menit % 60;
    return (
        [hari && `${hari} hari`, jam && `${jam} jam`, mnt && `${mnt} menit`]
            .filter(Boolean)
            .join(" ") || "0 menit"
    );
}

export default function HalamanRegistrasi() {
    const [posisiHalaman, setPosisiHalaman] = useState(1);
    const [PanduanK3Tampil, setPanduanK3Tampil] = useState(false);
    const [sudahSetujuK3, setSudahSetujuK3] = useState(false);
    const [jikaRombongan, setJikaRombongan] = useState(false);
    const [berhasilSubmit, setBerhasilSubmit] = useState(false);
    const [idKunjungan, setIdKunjungan] = useState("");
    const [sedangLoading, setSedangLoading] = useState(false);
    const [toastTampil, setToastTampil] = useState(true);
    const [setujuData, setSetujuData] = useState(false);
    const [fotoTamu, setFotoTamu] = useState<string | null>(null);
    const [fotoSelfie, setFotoSelfie] = useState<string | null>(null);
    // true bila KTP utama yang diunggah tegak (portrait) → submit diblokir.
    const [ktpPortrait, setKtpPortrait] = useState(false);
    const [dataForm, setDataForm] = useState({
        namaTamu: "", asalInstansi: "", email: "", noTelp: "", nik: "",
        ktp: null as File | null, selfie: null as File | null,
        karyawanDituju: "", departemen: "", tujuanKunjungan: "",
        suratTugas: null as File | null,
        tanggalCheckIn: "", jamCheckIn: "", tanggalCheckOut: "", jamCheckOut: "",
        anggotaRombongan: [{ nama: "", email: "", noTelp: "", nik: "", ktp: null as File | null, selfie: null as File | null, ktpPreview: null as string | null, selfiePreview: null as string | null, faceId: null as string | null, ktpScanId: null as string | null, statusWajah: null as string | null, statusKtp: null as string | null, ktpPortrait: false }],
    });

    // ── Hasil modul AI (scanId & faceId = rujukan data di server) ──
    const [ktpScanId, setKtpScanId] = useState<string | null>(null);
    const [faceId, setFaceId] = useState<string | null>(null);
    const [sedangScanKtp, setSedangScanKtp] = useState(false);
    const [sedangCekWajah, setSedangCekWajah] = useState(false);
    const [statusKtp, setStatusKtp] = useState<{ tone: "success" | "pending" | "error"; teks: string } | null>(null);
    const [statusWajah, setStatusWajah] = useState<{ tone: "success" | "pending" | "error"; teks: string } | null>(null);
    const [statusSuratTugas, setStatusSuratTugas] = useState<{ tone: "success" | "error"; teks: string } | null>(null);

    // Daftar departemen: ambil dari server (dikelola super admin), fallback ke
    // DAFTAR_DEPARTEMEN hardcoded bila gagal.
    const [daftarDepartemen, setDaftarDepartemen] = useState<string[]>(DAFTAR_DEPARTEMEN);
    useEffect(() => {
        let batal = false;
        fetch("/api/departemen")
            .then((r) => r.json())
            .then((j) => {
                if (batal) return;
                const nama = Array.isArray(j?.data) ? j.data.map((d: { nama: string }) => d.nama).filter(Boolean) : [];
                if (nama.length > 0) setDaftarDepartemen(nama);
            })
            .catch(() => { /* biarkan fallback */ });
        return () => { batal = true; };
    }, []);

    // Daftar karyawan tujuan untuk departemen terpilih (dropdown). Bila kosong,
    // field "Karyawan Dituju" fallback ke input bebas.
    const [daftarKaryawan, setDaftarKaryawan] = useState<{ id: number; nama: string; jabatan: string | null }[]>([]);
    useEffect(() => {
        const dep = dataForm.departemen;
        if (!dep) { setDaftarKaryawan([]); return; }
        let batal = false;
        fetch(`/api/karyawan?departemen=${encodeURIComponent(dep)}`)
            .then((r) => r.json())
            .then((j) => { if (!batal) setDaftarKaryawan(Array.isArray(j?.data) ? j.data : []); })
            .catch(() => { if (!batal) setDaftarKaryawan([]); });
        return () => { batal = true; };
    }, [dataForm.departemen]);

    const handleUploadKtp = async (file: File) => {
        if (!file) return;
        setFotoTamu(URL.createObjectURL(file));
        setDataForm((d) => ({ ...d, ktp: file }));
        setKtpScanId(null);

        // Blokir orientasi tegak: tandai field tidak valid bila portrait.
        const portrait = await cekFotoPortrait(file);
        setKtpPortrait(portrait);
        if (portrait) {
            setStatusKtp({ tone: "error", teks: "Foto KTP tegak (portrait). Unggah foto mendatar." });
            return;
        }

        setSedangScanKtp(true);
        setStatusKtp({ tone: "pending", teks: "Membaca KTP…" });
        try {
            const fd = new FormData();
            fd.append("ktp", file);
            const res = await fetch("/api/ai/ktp-scan", { method: "POST", body: fd });
            const hasil = await res.json();
            if (!hasil.ok) {
                // Pembacaan gagal tidak menghentikan registrasi — tamu isi manual.
                setStatusKtp({ tone: "error", teks: hasil.message ?? "KTP tidak terbaca, isi manual" });
                return;
            }
            setKtpScanId(hasil.scanId);
            // Isi otomatis; nilai yang sudah diketik tamu tidak ditimpa.
            setDataForm((d) => ({
                ...d,
                namaTamu: d.namaTamu || (hasil.nama ?? ""),
                nik: d.nik || (hasil.nik ?? ""),
            }));
            setStatusKtp(
                hasil.perluPeriksaManual
                    ? { tone: "pending", teks: hasil.catatan ?? "KTP terbaca — mohon periksa Nama & NIK" }
                    : { tone: "success", teks: "KTP terdeteksi & data terbaca" }
            );
        } catch {
            setStatusKtp({ tone: "error", teks: "Gagal menghubungi server, isi manual" });
        } finally {
            setSedangScanKtp(false);
        }
    };
    const handleUploadSelfie = async (file: File) => {
        if (!file) return;
        setFotoSelfie(URL.createObjectURL(file));
        setDataForm((d) => ({ ...d, selfie: file }));
        // Hapus embedding sebelumnya supaya tidak menumpuk di server.
        if (faceId) {
            fetch(`/api/ai/face-check?id=${faceId}`, { method: "DELETE" }).catch(() => {});
        }
        setFaceId(null);
        setSedangCekWajah(true);
        setStatusWajah({ tone: "pending", teks: "Memproses wajah…" });
        try {
            const fd = new FormData();
            fd.append("selfie", file);
            const res = await fetch("/api/ai/face-check", { method: "POST", body: fd });
            const hasil = await res.json();
            if (!hasil.ok) {
                setStatusWajah({ tone: "error", teks: hasil.message ?? "Wajah tidak terbaca, ambil ulang" });
                return;
            }
            setFaceId(hasil.faceId);
            setStatusWajah({ tone: "success", teks: "Wajah terdeteksi & siap enrollment" });
        } catch {
            setStatusWajah({ tone: "error", teks: "Gagal menghubungi server, coba lagi" });
        } finally {
            setSedangCekWajah(false);
        }
    };

    const handleUploadSuratTugas = (file: File | null) => {
        if (!file) return;
        const namaLower = file.name.toLowerCase();
        const tipeOk = MIME_SURAT_TUGAS.includes(file.type) || EXT_SURAT_TUGAS.some((x) => namaLower.endsWith(x));
        if (!tipeOk) {
            setStatusSuratTugas({ tone: "error", teks: "Hanya file PDF atau Word (.pdf, .doc, .docx)." });
            setDataForm((d) => ({ ...d, suratTugas: null }));
            return;
        }
        if (file.size > MAKS_SURAT_TUGAS) {
            setStatusSuratTugas({
                tone: "error",
                teks: `Ukuran ${(file.size / 1024 / 1024).toFixed(1)} MB melebihi batas ${MAKS_SURAT_TUGAS / 1024 / 1024} MB.`,
            });
            setDataForm((d) => ({ ...d, suratTugas: null }));
            return;
        }
        setDataForm((d) => ({ ...d, suratTugas: file }));
        setStatusSuratTugas({ tone: "success", teks: `Terlampir: ${file.name}` });
    };

    const handleSubmit = async (e?: React.FormEvent) => {
        if (e) e.preventDefault();
        if (!validasiStep1() || !validasiStep2()) return;
        setSedangLoading(true);
        try {
            const formDataBaru = new FormData();
            formDataBaru.append("namaTamu", dataForm.namaTamu);
            formDataBaru.append("email", dataForm.email);
            formDataBaru.append("asalInstansi", dataForm.asalInstansi);
            formDataBaru.append("noTelp", dataForm.noTelp);
            formDataBaru.append("nik", dataForm.nik);
            formDataBaru.append("karyawanDituju", dataForm.karyawanDituju);
            formDataBaru.append("departemen", dataForm.departemen);
            formDataBaru.append("tujuanKunjungan", dataForm.tujuanKunjungan);
            if (dataForm.suratTugas) {
                formDataBaru.append("suratTugas", dataForm.suratTugas);
            }
            formDataBaru.append("tanggalCheckIn", dataForm.tanggalCheckIn);
            formDataBaru.append("jamCheckIn", dataForm.jamCheckIn);
            formDataBaru.append("tanggalCheckOut", dataForm.tanggalCheckOut);
            formDataBaru.append("jamCheckOut", dataForm.jamCheckOut);
            if (ktpScanId) formDataBaru.append("ktpScanId", ktpScanId);
            if (faceId) formDataBaru.append("faceId", faceId);
            if (jikaRombongan) {
                formDataBaru.append("anggotaRombongan", JSON.stringify(dataForm.anggotaRombongan));
            }
            if (dataForm.ktp) {
                formDataBaru.append("ktp", dataForm.ktp);
            }
            // Catatan: endpoint /api/tamu perlu menerima field "selfie" agar foto ini tersimpan.
            if (dataForm.selfie) {
                formDataBaru.append("selfie", dataForm.selfie);
            }
            const response = await fetch("/api/tamu", {
                method: "POST",
                body: formDataBaru,
            });
            const result = await response.json();
            if (result.ok) {
                const realId = `PKC-${String(result.data.id).padStart(4, "0")}`;
                setIdKunjungan(realId);
                setBerhasilSubmit(true);
            } else {
                alert("Gagal mengirim data: " + result.message);
            }
        } catch (error) {
            console.error("Error submit data:", error);
            alert("Terjadi kesalahan sistem saat mengirim data.");
        } finally {
            setSedangLoading(false);
        }
    };

    const ubahField = (namaField: string, nilai: any) => {
        if (namaField === "namaTamu" || namaField === "karyawanDituju") {
            nilai = nilai.replace(/[^a-zA-Z\s]/g, "");
        }

        if (namaField === "noTelp" || namaField === "nik") {
            nilai = nilai.replace(/\D/g, "");
        }

        if (namaField === "nik" && nilai.length > 16) {
            nilai = nilai.slice(0, 16);
        }

        setDataForm((d) => ({
            ...d,
            [namaField]: nilai,
        }));
    };

    const ubahAnggota = (
        index: number,
        namaField: string,
        nilai: string | boolean
    ) => {
        if (typeof nilai === "string") {
            if (namaField === "nama") {
                nilai = nilai.replace(/[^a-zA-Z\s]/g, "");
            }

            if (namaField === "noTelp" || namaField === "nik") {
                nilai = nilai.replace(/\D/g, "");
            }

            if (namaField === "nik" && nilai.length > 16) {
                nilai = nilai.slice(0, 16);
            }
        }

        setDataForm((d) => {
            const arr = [...d.anggotaRombongan];

            arr[index] = {
                ...arr[index],
                [namaField]: nilai,
            };

            return {
                ...d,
                anggotaRombongan: arr,
            };
        });
    };

    const hapusAnggota = (index: number) =>
        setDataForm((d) => ({
            ...d,
            anggotaRombongan: d.anggotaRombongan.filter((_, i) => i !== index),
        }));
    const tambahAnggota = () =>
        setDataForm((d) => ({
            ...d,
            anggotaRombongan: [
                ...d.anggotaRombongan,
                { nama: "", email: "", noTelp: "", nik: "", ktp: null, selfie: null, ktpPreview: null, selfiePreview: null, faceId: null, ktpScanId: null, statusWajah: null, statusKtp: null, ktpPortrait: false },
            ],
        }));

    /** Update satu field satu anggota (dipakai handler async agar tak saling timpa). */
    const setFieldAnggota = (index: number, patch: Record<string, any>) => {
        setDataForm((d) => {
            const arr = [...d.anggotaRombongan];
            arr[index] = { ...arr[index], ...patch };
            return { ...d, anggotaRombongan: arr };
        });
    };

    const handleUploadKtpAnggota = async (file: any, index: number) => {
        if (!file) return;
        const preview = URL.createObjectURL(file);

        // Blokir orientasi tegak untuk KTP anggota.
        const portrait = await cekFotoPortrait(file);
        if (portrait) {
            setFieldAnggota(index, {
                ktp: file,
                ktpPreview: preview,
                ktpScanId: null,
                ktpPortrait: true,
                statusKtp: "Foto KTP tegak (portrait). Unggah foto mendatar.",
            });
            return;
        }

        setFieldAnggota(index, { ktp: file, ktpPreview: preview, ktpScanId: null, ktpPortrait: false, statusKtp: "Membaca KTP…" });
        try {
            const fd = new FormData();
            fd.append("ktp", file);
            const res = await fetch("/api/ai/ktp-scan", { method: "POST", body: fd });
            const hasil = await res.json();
            if (!hasil.ok) {
                setFieldAnggota(index, { statusKtp: hasil.message ?? "KTP tidak terbaca, isi manual" });
                return;
            }
            // Autofill lembut: hanya mengisi yang masih kosong, tidak menimpa ketikan.
            setDataForm((d) => {
                const arr = [...d.anggotaRombongan];
                const a = arr[index];
                arr[index] = {
                    ...a,
                    ktpScanId: hasil.scanId,
                    nama: a.nama || (hasil.nama ?? ""),
                    nik: a.nik || (hasil.nik ?? ""),
                    statusKtp: hasil.perluPeriksaManual
                        ? (hasil.catatan ?? "KTP terbaca — periksa Nama & NIK")
                        : "KTP terdeteksi & data terbaca",
                };
                return { ...d, anggotaRombongan: arr };
            });
        } catch {
            setFieldAnggota(index, { statusKtp: "Gagal menghubungi server, isi manual" });
        }
    };

    const handleUploadSelfieAnggota = async (file: any, index: number) => {
        if (!file) return;
        const preview = URL.createObjectURL(file);
        const faceLama = dataForm.anggotaRombongan[index]?.faceId;
        if (faceLama) {
            fetch(`/api/ai/face-check?id=${faceLama}`, { method: "DELETE" }).catch(() => {});
        }
        setFieldAnggota(index, { selfie: file, selfiePreview: preview, faceId: null, statusWajah: "Memproses wajah…" });
        try {
            const fd = new FormData();
            fd.append("selfie", file);
            const res = await fetch("/api/ai/face-check", { method: "POST", body: fd });
            const hasil = await res.json();
            if (!hasil.ok) {
                setFieldAnggota(index, { statusWajah: hasil.message ?? "Wajah tidak terbaca, ambil ulang" });
                return;
            }
            setFieldAnggota(index, { faceId: hasil.faceId, statusWajah: "Wajah terdeteksi & siap enrollment" });
        } catch {
            setFieldAnggota(index, { statusWajah: "Gagal menghubungi server, coba lagi" });
        }
    };

    const validasiStep1 = () => {
        if (!dataForm.namaTamu.trim()) return alert("Nama tamu wajib diisi!"), false;
        if (!dataForm.asalInstansi.trim()) return alert("Asal instansi wajib diisi!"), false;
        if (!dataForm.email) return alert("Email wajib diisi!"), false;
        if (!dataForm.email.includes("@")) return alert("Format email tidak valid (harus mengandung @)!"), false;
        if (!dataForm.noTelp) return alert("Nomor telepon wajib diisi!"), false;
        if (!fotoTamu) return alert("Gambar KTP wajib diunggah!"), false;
        if (ktpPortrait) return alert("Foto KTP tegak (portrait). Unggah foto KTP mendatar/landscape."), false;
        if (!dataForm.nik) return alert("NIK wajib diisi (16 angka)!"), false;
        if (dataForm.nik.length !== 16) return alert("NIK harus 16 angka! Cek kembali NIK Anda!"), false;
        if (!fotoSelfie) return alert("Foto selfie wajib diunggah untuk face enrollment!"), false;
        if (jikaRombongan) {
            for (let i = 0; i < dataForm.anggotaRombongan.length; i++) {
                const ang = dataForm.anggotaRombongan[i];
                if (!ang.nama.trim()) return alert(`Nama anggota rombongan ke-${i + 1} wajib diisi!`), false;
                if (!ang.email) return alert(`Email anggota rombongan ke-${i + 1} wajib diisi!`), false;
                if (!ang.email.includes("@")) return alert(`Format email anggota rombongan ke-${i + 1} tidak valid!`), false;
                if (!ang.noTelp) return alert(`Nomor telepon anggota rombongan ke-${i + 1} wajib diisi!`), false;
                if (!cekNik(ang.nik)) return alert(`NIK anggota rombongan ke-${i + 1} harus 16 angka! Cek kembali NIK-nya.`), false;
                if (ang.ktpPortrait) return alert(`Foto KTP anggota rombongan ke-${i + 1} tegak (portrait). Unggah foto mendatar.`), false;
                if (!ang.faceId) return alert(`Foto selfie anggota rombongan ke-${i + 1} wajib diunggah & terdeteksi untuk face enrollment!`), false;
            }
        }
        return true;
    };

    const validasiStep2 = () => {
        if (!dataForm.karyawanDituju.trim()) return alert("Karyawan dituju wajib diisi!"), false;
        if (!dataForm.departemen) return alert("Departemen wajib dipilih!"), false;
        if (!dataForm.tujuanKunjungan.trim()) return alert("Tujuan wajib diisi!"), false;
        if (!dataForm.tanggalCheckIn) return alert("Tanggal Check-in wajib diisi!"), false;
        if (!dataForm.jamCheckIn) return alert("Waktu Check-in wajib diisi!"), false;
        if (!dataForm.tanggalCheckOut) return alert("Tanggal Check-out wajib diisi!"), false;
        if (!dataForm.jamCheckOut) return alert("Waktu Check-out wajib diisi!"), false;

        const checkInFull = new Date(`${dataForm.tanggalCheckIn}T${dataForm.jamCheckIn}`);
        const checkOutFull = new Date(`${dataForm.tanggalCheckOut}T${dataForm.jamCheckOut}`);
        if (checkOutFull <= checkInFull) {
            alert("Waktu Check-out harus lebih lambat dari waktu Check-in!");
            return false;
        }
        if (!sudahSetujuK3) {
            alert("Anda harus menyetujui panduan K3 sebelum melanjutkan!");
            setPanduanK3Tampil(true);
            return false;
        }
        return true;
    };

    const resetForm = () => {
        setIdKunjungan(""); setBerhasilSubmit(false); setPosisiHalaman(1);
        setSudahSetujuK3(false); setJikaRombongan(false); setFotoTamu(null);
        setFotoSelfie(null); setSetujuData(false); setToastTampil(true);
        setKtpScanId(null); setFaceId(null); setKtpPortrait(false);
        setStatusKtp(null); setStatusWajah(null); setStatusSuratTugas(null);
        setSedangScanKtp(false); setSedangCekWajah(false);
        setDataForm({
            namaTamu: "", asalInstansi: "", email: "", noTelp: "", nik: "", ktp: null, selfie: null,
            karyawanDituju: "", departemen: "", tujuanKunjungan: "",
            suratTugas: null,
            tanggalCheckIn: "", jamCheckIn: "", tanggalCheckOut: "", jamCheckOut: "",
            anggotaRombongan: [{ nama: "", email: "", noTelp: "", nik: "", ktp: null, selfie: null, ktpPreview: null, selfiePreview: null, faceId: null, ktpScanId: null, statusWajah: null, statusKtp: null, ktpPortrait: false }],
        });
    };

    // Indikator validitas (untuk badge & gating tombol kirim)
    const emailValid = cekEmail(dataForm.email);
    const telpValid = cekTelp(dataForm.noTelp);
    const nikValid = cekNik(dataForm.nik);
    const jadwalValid =
        !!dataForm.tanggalCheckIn && !!dataForm.jamCheckIn &&
        !!dataForm.tanggalCheckOut && !!dataForm.jamCheckOut &&
        new Date(`${dataForm.tanggalCheckOut}T${dataForm.jamCheckOut}`) >
            new Date(`${dataForm.tanggalCheckIn}T${dataForm.jamCheckIn}`);
    const durasi = hitungDurasi(
        dataForm.tanggalCheckIn, dataForm.jamCheckIn,
        dataForm.tanggalCheckOut, dataForm.jamCheckOut
    );

    // Daftar data wajib yang belum lengkap (dipakai di step 3)
    const dataKurang: string[] = [];
    if (!dataForm.namaTamu.trim()) dataKurang.push("Nama lengkap");
    if (!dataForm.asalInstansi.trim()) dataKurang.push("Asal instansi");
    if (!nikValid) dataKurang.push("NIK (16 digit)");
    if (!emailValid) dataKurang.push("Email valid");
    if (!telpValid) dataKurang.push("Nomor telepon");
    if (!fotoTamu) dataKurang.push("Foto KTP");
    if (ktpPortrait) dataKurang.push("Foto KTP mendatar (bukan portrait)");
    if (!fotoSelfie) dataKurang.push("Foto selfie");
    if (jikaRombongan) {
        dataForm.anggotaRombongan.forEach((a, i) => {
            if (!a.nama.trim() || !cekEmail(a.email) || !a.noTelp)
                dataKurang.push(`Data anggota rombongan ${i + 1}`);
            if (a.ktpPortrait)
                dataKurang.push(`Foto KTP anggota ${i + 1} mendatar`);
        });
    }
    if (!dataForm.karyawanDituju.trim()) dataKurang.push("Karyawan dituju");
    if (!dataForm.departemen) dataKurang.push("Departemen");
    if (!dataForm.tujuanKunjungan.trim()) dataKurang.push("Tujuan kunjungan");
    if (!jadwalValid) dataKurang.push("Jadwal kunjungan");
    if (!sudahSetujuK3) dataKurang.push("Persetujuan panduan K3");
    const dataLengkap = dataKurang.length === 0;

    // ══════════════ LAYAR SUKSES ══════════════
    if (berhasilSubmit) {
        const jumlahTamu = 1 + (jikaRombongan ? dataForm.anggotaRombongan.length : 0);
        return (
            <div className="min-h-screen bg-gray-50 font-sans">
                <Navbar halamanAktif="registrasi" />
                <div className="max-w-[700px] mx-auto px-4 py-8 pb-16">
                    <div className="flex flex-col items-center justify-center w-full mt-4">
                        <div className="w-16 h-16 rounded-full bg-green-100 border-[3px] border-green-600 flex items-center justify-center mb-4">
                            <Check className="w-8 h-8 text-green-600" strokeWidth={3} />
                        </div>
                        <h2 className="text-2xl font-bold text-gray-900">Registrasi Diterima</h2>
                        <p className="text-gray-600 text-sm mt-1 text-center max-w-md">
                            Permohonan kunjungan Anda <strong>menunggu persetujuan</strong> dari
                            admin departemen. Tiket beserta QR Code akan dikirim ke{" "}
                            <strong className="text-green-700">{dataForm.email}</strong>{" "}
                            <strong>setelah disetujui</strong>. Mohon cek email Anda secara berkala.
                        </p>

                        <div className="relative w-full max-w-md bg-white border border-gray-200 rounded-3xl p-8 mt-6 flex flex-col items-center gap-4 shadow-sm overflow-hidden">
                            <div className="bg-amber-50 w-full rounded-xl p-4 border border-amber-200 text-center">
                                <p className="text-xs uppercase tracking-wider text-amber-700 font-semibold mb-1">
                                    Status
                                </p>
                                <p className="text-sm font-semibold text-amber-800">
                                    Menunggu persetujuan admin departemen
                                </p>
                            </div>
                            <div className="bg-green-50 w-full rounded-xl p-4 border border-green-100 text-center">
                                <p className="text-sm text-green-700 mb-1">ID Kunjungan</p>
                                <p className="text-2xl font-black tracking-wider text-green-800">
                                    {idKunjungan}
                                </p>
                                <p className="text-[11px] text-green-600 mt-1">
                                    Simpan ID ini untuk referensi; tiket QR menyusul lewat email.
                                </p>
                            </div>
                        </div>

                        <div className="w-full max-w-md bg-white border border-gray-200 rounded-2xl p-5 mt-5">
                            <h4 className="text-sm font-bold text-gray-800 mb-1">Ringkasan</h4>
                            <BarisKonfirmasi label="Nama Tamu" nilai={dataForm.namaTamu} />
                            <BarisKonfirmasi
                                label="Jumlah Tamu"
                                nilai={`${jumlahTamu} orang${jikaRombongan ? " (rombongan)" : ""}`}
                            />
                            <BarisKonfirmasi
                                label="Tujuan"
                                nilai={`${dataForm.departemen} · ${dataForm.karyawanDituju}`}
                            />
                            <BarisKonfirmasi
                                label="Jadwal"
                                nilai={`${formatTanggal(dataForm.tanggalCheckIn)}, ${dataForm.jamCheckIn} WIB`}
                            />
                        </div>

                        <div className="mt-8 flex gap-4">
                            <Button
                                className="bg-green-600 hover:bg-green-700 text-white h-12 px-8 rounded-xl font-semibold shadow-md transition-all"
                                onClick={resetForm}
                            >
                                Registrasi Baru
                            </Button>
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    // ══════════════ FORMULIR (STEP 1–3) ══════════════
    return (
        <div className="min-h-screen bg-gray-50 font-sans">
            <Navbar halamanAktif="registrasi" />

            {/* Toast peringatan (step 1 & 2) */}
            {toastTampil && posisiHalaman < 3 && (
                <div className="fixed top-20 right-5 z-[200] max-w-xs bg-red-50 border border-red-200 rounded-xl p-4 shadow-lg animate-in slide-in-from-right-5">
                    <div className="flex items-start gap-2.5">
                        <div className="w-6 h-6 bg-red-100 rounded-full flex items-center justify-center shrink-0 mt-0.5">
                            <AlertTriangle className="w-3.5 h-3.5 text-red-500" />
                        </div>
                        <div className="flex-1">
                            <h4 className="text-sm font-bold text-red-800">Perhatian</h4>
                            <p className="text-xs text-red-600/80 leading-relaxed mt-1">
                                Pastikan rencana kunjungan telah disetujui oleh pihak tujuan sebelum
                                mengisi formulir registrasi.
                            </p>
                        </div>
                    </div>
                </div>
            )}

            <PanduanK3
                open={PanduanK3Tampil}
                onOpenChange={setPanduanK3Tampil}
                onAgree={() => {
                    setSudahSetujuK3(true);
                    setPanduanK3Tampil(false);
                }}
            />

            <div className="max-w-[700px] mx-auto px-4 py-8 pb-16">
                <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
                    <KomponenStep posisiHalaman={posisiHalaman} />

                    {/* ─────────── STEP 1: DATA TAMU ─────────── */}
                    {posisiHalaman === 1 && (
                        <div className="p-8">
                            <h2 className="text-2xl font-bold text-gray-900 mb-1">Data Tamu</h2>
                            <p className="text-sm text-gray-500 mb-6">
                                Masukkan informasi pribadi Anda untuk proses registrasi kunjungan
                            </p>

                            {/* Identitas KTP */}
                            <div className="space-y-2 mb-5">
                                <Label className="text-sm font-medium">
                                    Upload Gambar KTP<span className="text-red-500">*</span>
                                </Label>
                                <UploadArea name="ktp-utama" onFileChange={handleUploadKtp}>
                                    <div className="flex flex-col items-center justify-center text-center px-5 py-6 border-2 border-dashed border-green-500 rounded-xl cursor-pointer bg-green-50/60 hover:bg-green-100/60 transition-colors">
                                        {/* Panduan bingkai KTP mendatar — rasio kartu ID standar 85,6×54 mm. */}
                                        <div className="relative w-full max-w-[280px] aspect-[85.6/54] mx-auto mb-3 rounded-lg border-2 border-dashed border-green-500/60 bg-white/40 flex items-center justify-center overflow-hidden">
                                            <span className="absolute -top-0.5 -left-0.5 w-5 h-5 border-t-2 border-l-2 border-green-600 rounded-tl-lg z-10" />
                                            <span className="absolute -top-0.5 -right-0.5 w-5 h-5 border-t-2 border-r-2 border-green-600 rounded-tr-lg z-10" />
                                            <span className="absolute -bottom-0.5 -left-0.5 w-5 h-5 border-b-2 border-l-2 border-green-600 rounded-bl-lg z-10" />
                                            <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 border-b-2 border-r-2 border-green-600 rounded-br-lg z-10" />
                                            {fotoTamu ? (
                                                <img
                                                    src={fotoTamu}
                                                    alt="Preview KTP"
                                                    className="w-full h-full object-contain"
                                                />
                                            ) : (
                                                <div className="flex flex-col items-center">
                                                    <div className="w-11 h-11 bg-green-100 rounded-xl flex items-center justify-center mb-1.5">
                                                        <IdCard className="w-5 h-5 text-green-700" />
                                                    </div>
                                                    <span className="text-[10px] font-medium text-green-700/80">
                                                        Posisikan KTP mendatar di dalam bingkai
                                                    </span>
                                                </div>
                                            )}
                                        </div>
                                        <span className="text-sm font-semibold text-gray-800">
                                            {dataForm.ktp ? dataForm.ktp.name : "Pilih atau ambil foto KTP"}
                                        </span>
                                        <span className="text-[11px] text-gray-500 mt-1 leading-relaxed">
                                            Format: JPG, PNG, JPEG. Pastikan foto jelas dan tidak terpotong.
                                        </span>
                                    </div>
                                </UploadArea>
                                <p className="text-[11px] font-medium text-amber-600">
                                    ⚠️ Unggah foto KTP dalam posisi mendatar/landscape sesuai bingkai.
                                </p>
                                {ktpPortrait && (
                                    <p className="text-[11px] font-semibold text-red-600">
                                        Foto KTP tegak (portrait). Unggah foto mendatar.
                                    </p>
                                )}
                                {fotoTamu && (
                                    <div className="mt-2 flex items-center gap-3 bg-green-50/60 border border-green-200 rounded-xl p-3">
                                        <img
                                            src={fotoTamu}
                                            alt="Preview KTP"
                                            className="w-20 h-[50px] object-contain rounded-md border border-gray-200 bg-white shrink-0"
                                        />
                                        <div className="flex-1 min-w-0">
                                            <div className="flex flex-wrap gap-1.5">
                                                {sedangScanKtp ? (
                                                    <VerifBadge tone="pending">Membaca KTP…</VerifBadge>
                                                ) : statusKtp ? (
                                                    <VerifBadge tone={statusKtp.tone}>{statusKtp.teks}</VerifBadge>
                                                ) : (
                                                    <VerifBadge tone="pending">Menunggu pembacaan…</VerifBadge>
                                                )}
                                            </div>
                                            <p className="text-[11px] text-gray-500 mt-1 truncate">
                                                {dataForm.ktp?.name}
                                            </p>
                                        </div>
                                    </div>
                                )}
                                <p className="text-[11px] text-gray-500">
                                    Foto KTP diproses untuk mendeteksi dan mengekstrak data secara otomatis.
                                </p>
                            </div>

                            {/* Nama & NIK */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div className="space-y-2">
                                    <Label className="text-sm font-medium">
                                        Nama Lengkap<span className="text-red-500">*</span>
                                    </Label>
                                    <Input
                                        placeholder="Masukkan nama lengkap"
                                        value={dataForm.namaTamu}
                                        onChange={(e) => ubahField("namaTamu", e.target.value)}
                                    />
                                </div>
                                <div className="space-y-2">
                                    <Label className="text-sm font-medium">
                                        NIK<span className="text-red-500">*</span>
                                    </Label>
                                    <Input
                                        type="text"
                                        placeholder="3215xxxxxxxxxxxx"
                                        value={dataForm.nik}
                                        onChange={(e) => ubahField("nik", e.target.value)}
                                        maxLength={16}
                                    />
                                    {dataForm.nik.length > 0 && (
                                        <VerifBadge tone={nikValid ? "success" : "error"}>
                                            {nikValid ? "NIK valid (16 digit)" : `NIK harus 16 digit (${dataForm.nik.length}/16)`}
                                        </VerifBadge>
                                    )}
                                </div>
                            </div>

                            {/* Kontak */}
                            <div className="space-y-4">
                                <div className="space-y-2">
                                    <Label className="text-sm font-medium">
                                        Asal Instansi / Perusahaan<span className="text-red-500">*</span>
                                    </Label>
                                    <Input
                                        placeholder="Contoh: PT PLN Persero"
                                        value={dataForm.asalInstansi}
                                        onChange={(e) => ubahField("asalInstansi", e.target.value)}
                                    />
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div className="space-y-2">
                                        <Label className="text-sm font-medium">
                                            Email<span className="text-red-500">*</span>
                                        </Label>
                                        <Input
                                            type="email"
                                            placeholder="email@contoh.com"
                                            value={dataForm.email}
                                            onChange={(e) => ubahField("email", e.target.value)}
                                        />
                                        {dataForm.email.length > 0 && (
                                            <VerifBadge tone={emailValid ? "success" : "error"}>
                                                {emailValid ? "Format email valid" : 'Email wajib mengandung "@"'}
                                            </VerifBadge>
                                        )}
                                    </div>
                                    <div className="space-y-2">
                                        <Label className="text-sm font-medium">
                                            Nomor Telepon<span className="text-red-500">*</span>
                                        </Label>
                                        <Input
                                            type="tel"
                                            placeholder="08xxxxxxxxxx"
                                            value={dataForm.noTelp}
                                            onChange={(e) => ubahField("noTelp", e.target.value)}
                                        />
                                        {dataForm.noTelp.length > 0 && (
                                            <VerifBadge tone={telpValid ? "success" : "pending"}>
                                                {telpValid ? "Nomor valid" : "Masukkan nomor yang valid"}
                                            </VerifBadge>
                                        )}
                                    </div>
                                </div>
                            </div>

                            {/* Selfie — Face Enrollment */}
                            <div className="space-y-2">
                                <Label className="text-sm font-medium">
                                    Upload Foto Selfie<span className="text-red-500">*</span>
                                </Label>
                                <KameraSelfie namaFile="selfie-utama" onCapture={handleUploadSelfie} />
                                {fotoSelfie && (
                                    <div className="mt-2 flex items-center gap-3 bg-green-50/60 border border-green-200 rounded-xl p-3">
                                        <img
                                            src={fotoSelfie}
                                            alt="Preview selfie"
                                            className="w-12 h-12 object-cover rounded-full border-2 border-green-500 shrink-0"
                                        />
                                        <div className="flex flex-wrap gap-1.5">
                                            {sedangCekWajah ? (
                                                <VerifBadge tone="pending">Memproses wajah…</VerifBadge>
                                            ) : statusWajah ? (
                                                <VerifBadge tone={statusWajah.tone}>{statusWajah.teks}</VerifBadge>
                                            ) : (
                                                <VerifBadge tone="pending">Menunggu proses…</VerifBadge>
                                            )}
                                        </div>
                                    </div>
                                )}
                                <p className="text-[11px] text-gray-500">
                                    Pastikan wajah terlihat jelas, menghadap ke depan, dan pencahayaan cukup.
                                </p>
                            </div>

                            {/* Rombongan */}
                            <div className="pt-6 mt-6 border-t border-gray-100">
                                <p className="text-sm text-gray-600 mb-3">
                                    Centang jika Anda membawa anggota rombongan
                                </p>
                                <div
                                    onClick={() => setJikaRombongan(!jikaRombongan)}
                                    className={`flex items-center gap-3 p-3.5 border rounded-xl cursor-pointer select-none transition-colors ${jikaRombongan ? "border-green-600 bg-green-50/60" : "border-gray-200 hover:border-green-500"}`}
                                >
                                    <Checkbox
                                        checked={jikaRombongan}
                                        onCheckedChange={(checked) => setJikaRombongan(checked as boolean)}
                                        className="data-[state=checked]:bg-green-600 data-[state=checked]:border-green-600"
                                    />
                                    <div className="text-sm font-semibold text-gray-800">
                                        Kunjungan Rombongan (lebih dari 1 tamu)
                                    </div>
                                </div>
                            </div>

                            {jikaRombongan && (
                                <div className="mt-4 space-y-4">
                                    {dataForm.anggotaRombongan.map((anggota, index) => (
                                        <div key={index} className="border border-green-200 rounded-xl overflow-hidden bg-white">
                                            <div className="flex items-center justify-between px-5 py-3 border-b border-green-100">
                                                <div className="flex items-center gap-2.5">
                                                    <div className="w-7 h-7 rounded-full bg-green-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                                                        {index + 1}
                                                    </div>
                                                    <h4 className="text-sm font-bold text-gray-800">Anggota Rombongan</h4>
                                                </div>
                                                {dataForm.anggotaRombongan.length > 1 && (
                                                    <button
                                                        type="button"
                                                        onClick={() => hapusAnggota(index)}
                                                        className="text-xs font-semibold text-red-500 border border-red-200 rounded-lg px-3 py-1.5 hover:bg-red-50 transition-colors"
                                                    >
                                                        Hapus
                                                    </button>
                                                )}
                                            </div>
                                            <div className="p-5 space-y-4">
                                                <div className="space-y-2">
                                                    <Label className="text-sm font-medium">
                                                        Upload KTP Anggota<span className="text-red-500">*</span>
                                                    </Label>
                                                    <UploadArea name={`ktp-anggota-${index}`} onFileChange={(file) => handleUploadKtpAnggota(file, index)}>
                                                        <div className="flex flex-col items-center justify-center text-center px-5 py-6 border-2 border-dashed border-green-500 rounded-xl cursor-pointer bg-green-50/60 hover:bg-green-100/60 transition-colors">
                                                            <div className="w-11 h-11 bg-green-100 rounded-xl flex items-center justify-center mb-2">
                                                                <IdCard className="w-5 h-5 text-green-700" />
                                                            </div>
                                                            <span className="text-sm font-semibold text-gray-800">
                                                                {anggota.ktp ? anggota.ktp.name : "Pilih atau ambil foto KTP"}
                                                            </span>
                                                            <span className="text-[11px] text-gray-500 mt-1 leading-relaxed">
                                                                Format: JPG, PNG, JPEG. Maks. 100MB
                                                            </span>
                                                            <span className="text-[11px] text-gray-500">
                                                                Pastikan foto KTP terlihat jelas dan tidak terpotong
                                                            </span>
                                                        </div>
                                                    </UploadArea>
                                                    {anggota.statusKtp && (
                                                        <p className={`text-[11px] font-medium ${anggota.ktpPortrait ? "text-red-600 font-semibold" : "text-gray-500"}`}>{anggota.statusKtp}</p>
                                                    )}
                                                </div>

                                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                                    <div className="space-y-2">
                                                        <Label className="text-sm font-medium">
                                                            Nama Lengkap<span className="text-red-500">*</span>
                                                        </Label>
                                                        <Input
                                                            placeholder="Akan terisi otomatis dari KTP"
                                                            value={anggota.nama}
                                                            onChange={(e) => ubahAnggota(index, "nama", e.target.value)}
                                                        />
                                                    </div>
                                                    <div className="space-y-2">
                                                        <Label className="text-sm font-medium">
                                                            NIK<span className="text-red-500">*</span>
                                                        </Label>
                                                        <Input
                                                            placeholder="Akan terisi otomatis dari KTP"
                                                            value={anggota.nik}
                                                            onChange={(e) => ubahAnggota(index, "nik", e.target.value)}
                                                            maxLength={16}
                                                        />
                                                        {anggota.nik.length > 0 ? (
                                                            <VerifBadge tone={cekNik(anggota.nik) ? "success" : "error"}>
                                                                {cekNik(anggota.nik) ? "NIK valid (16 digit)" : `NIK harus 16 digit (${anggota.nik.length}/16)`}
                                                            </VerifBadge>
                                                        ) : (
                                                            <p className="text-[11px] text-gray-500">NIK harus 16 digit</p>
                                                        )}
                                                    </div>
                                                </div>

                                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                                    <div className="space-y-2">
                                                        <Label className="text-sm font-medium">
                                                            Email<span className="text-red-500">*</span>
                                                        </Label>
                                                        <Input
                                                            placeholder="email@contoh.com"
                                                            type="email"
                                                            value={anggota.email}
                                                            onChange={(e) => ubahAnggota(index, "email", e.target.value)}
                                                        />
                                                        {anggota.email.length > 0 ? (
                                                            <VerifBadge tone={cekEmail(anggota.email) ? "success" : "error"}>
                                                                {cekEmail(anggota.email) ? "Format email valid" : 'Email wajib mengandung "@"'}
                                                            </VerifBadge>
                                                        ) : (
                                                            <p className="text-[11px] text-gray-500">Email wajib mengandung &quot;@&quot;</p>
                                                        )}
                                                    </div>
                                                    <div className="space-y-2">
                                                        <Label className="text-sm font-medium">
                                                            Nomor Telepon<span className="text-red-500">*</span>
                                                        </Label>
                                                        <Input
                                                            placeholder="08xxxxxxxxxxx"
                                                            type="tel"
                                                            value={anggota.noTelp}
                                                            onChange={(e) => ubahAnggota(index, "noTelp", e.target.value)}
                                                        />
                                                        {anggota.noTelp.length > 0 ? (
                                                            <VerifBadge tone={cekTelp(anggota.noTelp) ? "success" : "pending"}>
                                                                {cekTelp(anggota.noTelp) ? "Nomor valid" : "Masukkan nomor yang valid"}
                                                            </VerifBadge>
                                                        ) : (
                                                            <p className="text-[11px] text-gray-500">Nomor telepon harus valid (10-13 digit)</p>
                                                        )}
                                                    </div>
                                                </div>

                                                <div className="space-y-2">
                                                    <Label className="text-sm font-medium">
                                                        Foto Selfie Anggota<span className="text-red-500">*</span>
                                                    </Label>
                                                    <KameraSelfie
                                                        namaFile={`selfie-anggota-${index + 1}`}
                                                        onCapture={(file) => handleUploadSelfieAnggota(file, index)}
                                                    />
                                                    {anggota.statusWajah ? (
                                                        <p className={`text-[11px] font-medium ${anggota.faceId ? "text-green-600" : "text-amber-600"}`}>
                                                            {anggota.statusWajah}
                                                        </p>
                                                    ) : (
                                                        <p className="text-[11px] text-amber-600">
                                                            Selfie belum diunggah — anggota tanpa wajah terdaftar harus diverifikasi manual oleh petugas di gerbang.
                                                        </p>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    ))}

                                    <button
                                        type="button"
                                        onClick={tambahAnggota}
                                        className="w-full py-4 border-2 border-dashed border-gray-300 rounded-xl text-sm font-semibold text-gray-500 hover:border-green-500 hover:text-green-700 hover:bg-green-50/40 transition-colors"
                                    >
                                        + Tambah Anggota Rombongan
                                    </button>
                                </div>
                            )}

                            <div className="flex justify-end mt-8 pt-6 border-t border-gray-100">
                                <Button
                                    className="bg-green-600 text-white hover:bg-green-700"
                                    onClick={() => {
                                        if (validasiStep1()) setPosisiHalaman(2);
                                    }}
                                >
                                    Selanjutnya →
                                </Button>
                            </div>
                        </div>
                    )}

                    {/* ─────────── STEP 2: DETAIL KUNJUNGAN ─────────── */}
                    {posisiHalaman === 2 && (
                        <div className="p-8">
                            <h2 className="text-2xl font-bold text-gray-900 mb-1">Detail Kunjungan</h2>
                            <p className="text-sm text-gray-500 mb-6">
                                Informasi mengenai tujuan kunjungan Anda
                            </p>
                            <div className="space-y-4">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div className="space-y-2">
                                        <Label className="text-sm font-medium">
                                            Nama Karyawan yang Dituju<span className="text-red-500">*</span>
                                        </Label>
                                        {daftarKaryawan.length > 0 ? (
                                            <select
                                                value={dataForm.karyawanDituju}
                                                onChange={(e) => ubahField("karyawanDituju", e.target.value)}
                                                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-green-600 disabled:cursor-not-allowed disabled:opacity-50"
                                            >
                                                <option value="" disabled>Pilih karyawan</option>
                                                {daftarKaryawan.map((k) => (
                                                    <option key={k.id} value={k.nama}>
                                                        {k.nama}{k.jabatan ? ` — ${k.jabatan}` : ""}
                                                    </option>
                                                ))}
                                            </select>
                                        ) : (
                                            <Input
                                                placeholder="Nama karyawan"
                                                value={dataForm.karyawanDituju}
                                                onChange={(e) => ubahField("karyawanDituju", e.target.value)}
                                            />
                                        )}
                                    </div>
                                    <div className="space-y-2">
                                        <Label className="text-sm font-medium">
                                            Departemen<span className="text-red-500">*</span>
                                        </Label>
                                        <select
                                            value={dataForm.departemen}
                                            onChange={(e) => ubahField("departemen", e.target.value)}
                                            className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-green-600 disabled:cursor-not-allowed disabled:opacity-50"
                                        >
                                            <option value="" disabled>
                                                Pilih departemen
                                            </option>
                                            {daftarDepartemen.map((d) => (
                                                <option key={d} value={d}>
                                                    {d}
                                                </option>
                                            ))}
                                        </select>
                                        <p className="text-[11px] text-gray-400">
                                            Data departemen terhubung ke sistem internal perusahaan
                                        </p>
                                    </div>
                                </div>

                                <div className="space-y-2">
                                    <Label htmlFor="tujuan" className="text-sm font-medium">
                                        Tujuan Kunjungan<span className="text-red-500">*</span>
                                    </Label>
                                    <Textarea
                                        id="tujuan"
                                        placeholder="Ketik tujuan Anda (misal: Rapat, Audit, dll)"
                                        value={dataForm.tujuanKunjungan}
                                        onChange={(e) => ubahField("tujuanKunjungan", e.target.value)}
                                        className="min-h-[100px] resize-none"
                                    />
                                    <p className="text-[11px] text-gray-400 italic">
                                        * Jelaskan keperluan kunjungan Anda.
                                    </p>
                                </div>

                                {/* Surat Tugas (opsional) — PDF/Word, maks 10 MB */}
                                <div className="space-y-2">
                                    <Label htmlFor="surat-tugas" className="text-sm font-medium">
                                        Upload Surat Tugas{" "}
                                        <span className="text-[11px] font-normal text-gray-400">(opsional)</span>
                                    </Label>
                                    <input
                                        id="surat-tugas"
                                        type="file"
                                        accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                                        onChange={(e) => {
                                            handleUploadSuratTugas(e.currentTarget.files?.[0] ?? null);
                                            e.currentTarget.value = "";
                                        }}
                                        className="block w-full text-sm text-gray-600 file:mr-3 file:rounded-lg file:border-0 file:bg-green-600 file:px-4 file:py-2 file:text-sm file:font-semibold file:text-white hover:file:bg-green-700 cursor-pointer rounded-xl border border-gray-200 bg-gray-50 p-1.5"
                                    />
                                    {statusSuratTugas ? (
                                        <p className={`text-[11px] ${statusSuratTugas.tone === "error" ? "text-red-600" : "text-green-700"}`}>
                                            {statusSuratTugas.teks}
                                        </p>
                                    ) : (
                                        <p className="text-[11px] text-gray-400 italic">
                                            Format: PDF atau Word (.pdf, .doc, .docx). Maksimal 10 MB. Boleh dikosongkan.
                                        </p>
                                    )}
                                </div>

                                <div className="space-y-3">
                                    <Label className="text-sm font-medium">
                                        Jadwal Kunjungan <span className="text-red-500">*</span>
                                    </Label>
                                    <Card className="shadow-sm border-gray-200">
                                        <CardContent className="p-4 space-y-6">
                                            <div className="space-y-3">
                                                <Label className="text-sm font-medium text-green-700 flex items-center gap-2">
                                                    <Calendar className="w-4 h-4" /> Rencana Kedatangan (Check-in)
                                                    <span className="text-red-500">*</span>
                                                </Label>
                                                <div className="grid grid-cols-2 gap-4">
                                                    <Input
                                                        type="date"
                                                        value={dataForm.tanggalCheckIn}
                                                        onChange={(e) => ubahField("tanggalCheckIn", e.target.value)}
                                                        min={new Date().toISOString().split("T")[0]}
                                                    />
                                                    <Input
                                                        type="time"
                                                        value={dataForm.jamCheckIn}
                                                        onChange={(e) => ubahField("jamCheckIn", e.target.value)}
                                                    />
                                                </div>
                                            </div>
                                            <div className="border-t border-gray-100 pt-4"></div>
                                            <div className="space-y-3">
                                                <Label className="text-sm font-medium text-green-700 flex items-center gap-2">
                                                    <Calendar className="w-4 h-4" /> Rencana Kepulangan (Check-out)
                                                    <span className="text-red-500">*</span>
                                                </Label>
                                                <div className="grid grid-cols-2 gap-4">
                                                    <Input
                                                        type="date"
                                                        value={dataForm.tanggalCheckOut}
                                                        onChange={(e) => ubahField("tanggalCheckOut", e.target.value)}
                                                        min={dataForm.tanggalCheckIn || new Date().toISOString().split("T")[0]}
                                                    />
                                                    <Input
                                                        type="time"
                                                        value={dataForm.jamCheckOut}
                                                        onChange={(e) => ubahField("jamCheckOut", e.target.value)}
                                                    />
                                                </div>
                                            </div>
                                        </CardContent>
                                    </Card>
                                </div>

                                {/* K3 */}
                                <div className="bg-yellow-50 border border-yellow-200 rounded-xl p-5 mt-2">
                                    <div className="flex gap-3 items-start mb-3">
                                        <div className="w-9 h-9 bg-yellow-400 rounded-lg flex items-center justify-center shrink-0">
                                            <AlertTriangle className="w-5 h-5 text-white" />
                                        </div>
                                        <div className="flex-1">
                                            <strong className="text-sm text-yellow-900 block">
                                                Panduan K3 Wajib Dibaca
                                            </strong>
                                            <p className="text-xs text-yellow-800 mt-1">
                                                Sebelum memasuki area PT Pupuk Kujang, Anda wajib membaca dan
                                                menyetujui panduan Keselamatan &amp; Kesehatan Kerja (K3).
                                            </p>
                                        </div>
                                        <Button
                                            size="sm"
                                            className="bg-yellow-500 hover:bg-yellow-600 text-white shrink-0"
                                            onClick={() => setPanduanK3Tampil(true)}
                                        >
                                            Baca Panduan
                                        </Button>
                                    </div>
                                    <div className="flex items-center space-x-2 mt-3 pt-3 border-t border-yellow-200">
                                        <Checkbox
                                            id="k3-agree"
                                            checked={sudahSetujuK3}
                                            onCheckedChange={() =>
                                                sudahSetujuK3 ? setSudahSetujuK3(false) : setPanduanK3Tampil(true)
                                            }
                                            className="data-[state=checked]:bg-green-600 data-[state=checked]:border-green-600"
                                        />
                                        <Label
                                            htmlFor="k3-agree"
                                            className="cursor-pointer text-yellow-900 font-medium"
                                        >
                                            Saya telah membaca dan menyetujui panduan K3
                                        </Label>
                                        {sudahSetujuK3 && (
                                            <span className="bg-green-100 text-green-800 text-[10px] font-bold px-2 py-0.5 rounded-full ml-auto">
                                                ✓ Disetujui
                                            </span>
                                        )}
                                    </div>
                                </div>
                            </div>

                            <div className="flex justify-between mt-8 pt-6 border-t border-gray-100">
                                <Button variant="outline" onClick={() => setPosisiHalaman(1)}>
                                    ← Sebelumnya
                                </Button>
                                <Button
                                    className="bg-green-600 text-white hover:bg-green-700"
                                    onClick={() => {
                                        if (validasiStep2()) setPosisiHalaman(3);
                                    }}
                                >
                                    Selanjutnya →
                                </Button>
                            </div>
                        </div>
                    )}

                    {/* ─────────── STEP 3: KONFIRMASI ─────────── */}
                    {posisiHalaman === 3 && (
                        <div className="p-8">
                            <h2 className="text-2xl font-bold text-gray-900 mb-1">Konfirmasi Data</h2>
                            <p className="text-sm text-gray-500 mb-6">
                                Periksa kembali data Anda sebelum mengirim
                            </p>

                            {/* Banner kelengkapan */}
                            {dataLengkap ? (
                                <div className="flex items-start gap-2.5 rounded-xl px-4 py-3 mb-5 text-xs font-medium bg-green-50 border border-green-200 text-green-700">
                                    <Check className="w-4 h-4 shrink-0 mt-0.5" />
                                    <span>
                                        Semua data wajib sudah lengkap dan terverifikasi. Periksa sekali lagi
                                        sebelum mengirim.
                                    </span>
                                </div>
                            ) : (
                                <div className="flex items-start gap-2.5 rounded-xl px-4 py-3 mb-5 text-xs font-medium bg-yellow-50 border border-yellow-300 text-yellow-800">
                                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                                    <span>
                                        <b>{dataKurang.length} data wajib belum lengkap:</b>{" "}
                                        {[...new Set(dataKurang)].join(", ")}. Gunakan tombol <b>Ubah</b> untuk
                                        melengkapi.
                                    </span>
                                </div>
                            )}

                            {/* Data Tamu */}
                            <KartuReview
                                icon={<User className="w-4 h-4" />}
                                judul="Data Tamu"
                                onUbah={() => setPosisiHalaman(1)}
                            >
                                <BarisKonfirmasi label="Nama Lengkap" nilai={dataForm.namaTamu} kosong={!dataForm.namaTamu.trim()} />
                                <BarisKonfirmasi
                                    label="NIK"
                                    nilai={dataForm.nik}
                                    kosong={!dataForm.nik}
                                    badge={
                                        dataForm.nik ? (
                                            <VerifBadge tone={nikValid ? "success" : "error"}>
                                                {nikValid ? "NIK valid (16 digit)" : "NIK harus 16 digit"}
                                            </VerifBadge>
                                        ) : undefined
                                    }
                                />
                                <BarisKonfirmasi label="Asal Instansi" nilai={dataForm.asalInstansi} kosong={!dataForm.asalInstansi.trim()} />
                                <BarisKonfirmasi
                                    label="Email"
                                    nilai={dataForm.email}
                                    kosong={!dataForm.email}
                                    badge={
                                        dataForm.email ? (
                                            <VerifBadge tone={emailValid ? "success" : "error"}>
                                                {emailValid ? "Format valid" : "Format tidak valid"}
                                            </VerifBadge>
                                        ) : undefined
                                    }
                                />
                                <BarisKonfirmasi
                                    label="No. Telepon"
                                    nilai={dataForm.noTelp}
                                    kosong={!dataForm.noTelp}
                                    badge={
                                        dataForm.noTelp ? (
                                            <VerifBadge tone={telpValid ? "success" : "pending"}>
                                                {telpValid ? "Nomor valid" : "Periksa nomor"}
                                            </VerifBadge>
                                        ) : undefined
                                    }
                                />
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 py-3">
                                    <div className={`border rounded-xl p-3 flex items-center gap-3 ${fotoTamu ? "border-green-300 bg-green-50/60" : "border-dashed border-gray-300"}`}>
                                        {fotoTamu ? (
                                            <img src={fotoTamu} alt="KTP" className="w-16 h-10 object-cover rounded border border-gray-200 shrink-0" />
                                        ) : (
                                            <div className="w-16 h-10 rounded bg-gray-100 flex items-center justify-center shrink-0">
                                                <IdCard className="w-5 h-5 text-gray-400" />
                                            </div>
                                        )}
                                        <div className="min-w-0">
                                            <div className="text-xs font-bold mb-1">Foto KTP</div>
                                            {fotoTamu ? (
                                                <VerifBadge tone="success">Terunggah</VerifBadge>
                                            ) : (
                                                <span className="text-[11px] font-bold text-red-600">Belum diisi</span>
                                            )}
                                        </div>
                                    </div>
                                    <div className={`border rounded-xl p-3 flex items-center gap-3 ${fotoSelfie ? "border-green-300 bg-green-50/60" : "border-dashed border-gray-300"}`}>
                                        {fotoSelfie ? (
                                            <img src={fotoSelfie} alt="Selfie" className="w-10 h-10 object-cover rounded-full border-2 border-green-500 shrink-0" />
                                        ) : (
                                            <div className="w-10 h-10 rounded-full bg-gray-100 flex items-center justify-center shrink-0">
                                                <Camera className="w-5 h-5 text-gray-400" />
                                            </div>
                                        )}
                                        <div className="min-w-0">
                                            <div className="text-xs font-bold mb-1">Foto Selfie</div>
                                            {fotoSelfie ? (
                                                <VerifBadge tone="success">Siap enrollment</VerifBadge>
                                            ) : (
                                                <span className="text-[11px] font-bold text-red-600">Belum diisi</span>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </KartuReview>

                            {/* Rombongan */}
                            {jikaRombongan && (
                                <KartuReview
                                    icon={<Users className="w-4 h-4" />}
                                    judul={`Anggota Rombongan (${dataForm.anggotaRombongan.length})`}
                                    onUbah={() => setPosisiHalaman(1)}
                                >
                                    {dataForm.anggotaRombongan.map((a, i) => {
                                        const lengkap = a.nama.trim() && cekEmail(a.email) && a.noTelp;
                                        return (
                                            <div
                                                key={i}
                                                className="flex items-start gap-3 py-3 border-b border-gray-100 last:border-0"
                                            >
                                                <div className="w-6 h-6 rounded-full bg-green-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                                                    {i + 1}
                                                </div>
                                                <div className="flex-1 min-w-0">
                                                    <div className="text-sm font-bold">
                                                        {a.nama || (
                                                            <span className="text-red-600 text-xs">Nama belum diisi</span>
                                                        )}
                                                    </div>
                                                    <div className="text-[11px] text-gray-500 break-words">
                                                        {[a.email, a.noTelp].filter(Boolean).join(" · ") ||
                                                            "Kontak belum diisi"}
                                                    </div>
                                                    {!lengkap && (
                                                        <span className="inline-block mt-1.5 text-[11px] font-bold text-red-600 bg-red-50 px-2 py-0.5 rounded-full">
                                                            Data belum lengkap
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </KartuReview>
                            )}

                            {/* Detail Kunjungan */}
                            <KartuReview
                                icon={<Calendar className="w-4 h-4" />}
                                judul="Detail Kunjungan"
                                onUbah={() => setPosisiHalaman(2)}
                            >
                                <BarisKonfirmasi label="Karyawan Dituju" nilai={dataForm.karyawanDituju} kosong={!dataForm.karyawanDituju.trim()} />
                                <BarisKonfirmasi label="Departemen" nilai={dataForm.departemen} kosong={!dataForm.departemen} />
                                <BarisKonfirmasi label="Tujuan" nilai={dataForm.tujuanKunjungan} kosong={!dataForm.tujuanKunjungan.trim()} />
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 py-3">
                                    <div className="border border-gray-200 rounded-xl p-3.5 bg-gray-50">
                                        <div className="text-[10px] font-bold uppercase tracking-wider text-green-700 mb-1.5 flex items-center gap-1.5">
                                            <Calendar className="w-3 h-3" /> Check-in
                                        </div>
                                        {dataForm.tanggalCheckIn && dataForm.jamCheckIn ? (
                                            <>
                                                <div className="text-xs font-medium text-gray-500">
                                                    {formatTanggal(dataForm.tanggalCheckIn)}
                                                </div>
                                                <div className="text-xl font-extrabold tabular-nums">
                                                    {dataForm.jamCheckIn}
                                                    <span className="text-[11px] font-semibold text-gray-500 ml-1">WIB</span>
                                                </div>
                                            </>
                                        ) : (
                                            <span className="text-[11px] font-bold text-red-600">Belum diisi</span>
                                        )}
                                    </div>
                                    <div className="border border-gray-200 rounded-xl p-3.5 bg-gray-50">
                                        <div className="text-[10px] font-bold uppercase tracking-wider text-green-700 mb-1.5 flex items-center gap-1.5">
                                            <Calendar className="w-3 h-3" /> Check-out
                                        </div>
                                        {dataForm.tanggalCheckOut && dataForm.jamCheckOut ? (
                                            <>
                                                <div className="text-xs font-medium text-gray-500">
                                                    {formatTanggal(dataForm.tanggalCheckOut)}
                                                </div>
                                                <div className="text-xl font-extrabold tabular-nums">
                                                    {dataForm.jamCheckOut}
                                                    <span className="text-[11px] font-semibold text-gray-500 ml-1">WIB</span>
                                                </div>
                                            </>
                                        ) : (
                                            <span className="text-[11px] font-bold text-red-600">Belum diisi</span>
                                        )}
                                    </div>
                                </div>
                                {durasi && <BarisKonfirmasi label="Durasi Kunjungan" nilai={durasi} />}
                                <BarisKonfirmasi
                                    label="Panduan K3"
                                    nilai={
                                        sudahSetujuK3 ? (
                                            <VerifBadge tone="success">Disetujui</VerifBadge>
                                        ) : (
                                            <span className="text-[11px] font-bold text-red-600">Belum disetujui</span>
                                        )
                                    }
                                />
                            </KartuReview>

                            {/* Langkah setelah kirim */}
                            <div className="border border-gray-200 rounded-2xl p-5 my-5 bg-gray-50">
                                <h4 className="text-sm font-bold text-gray-800 mb-4">
                                    Setelah registrasi dikirim
                                </h4>
                                {[
                                    ["Pengajuan diteruskan", "Data Anda masuk ke sistem dan diarahkan ke karyawan/admin departemen yang dituju."],
                                    ["Menunggu persetujuan", "Mengirim formulir belum berarti kunjungan disetujui. Tunggu keputusan dari pihak yang berwenang."],
                                    ["Tiket & QR dikirim SETELAH disetujui", "Jika admin menyetujui, tiket beserta QR Code dikirim ke email. Jika ditolak, Anda menerima email beserta alasannya. Cek email secara berkala."],
                                ].map(([judul, isi], i, arr) => (
                                    <div key={i} className="flex items-start gap-3 relative pb-4 last:pb-0">
                                        {i < arr.length - 1 && (
                                            <div className="absolute left-[12px] top-[26px] bottom-0 w-0.5 bg-gray-200" />
                                        )}
                                        <div className="w-6 h-6 rounded-full bg-green-100 text-green-700 border-[1.5px] border-green-600 flex items-center justify-center text-xs font-bold shrink-0">
                                            {i + 1}
                                        </div>
                                        <div>
                                            <b className="block text-xs mb-0.5">{judul}</b>
                                            <span className="text-[11px] text-gray-500 leading-relaxed">{isi}</span>
                                        </div>
                                    </div>
                                ))}
                            </div>

                            {/* Pernyataan persetujuan */}
                            <div
                                onClick={() => setSetujuData(!setujuData)}
                                className="bg-green-50 border border-green-200 rounded-xl p-4 flex items-start gap-3 cursor-pointer select-none"
                            >
                                <Checkbox
                                    checked={setujuData}
                                    onCheckedChange={(checked) => setSetujuData(checked as boolean)}
                                    className="mt-0.5 data-[state=checked]:bg-green-600 data-[state=checked]:border-green-600"
                                />
                                <p className="text-xs leading-relaxed font-medium text-gray-700">
                                    Saya menyatakan data yang diisi benar dan sesuai dengan orang yang akan
                                    berkunjung, serta menyetujui pemrosesan foto KTP, foto selfie, dan data
                                    biometrik wajah untuk keperluan verifikasi kunjungan.
                                    <span className="block text-gray-500 font-normal mt-1">
                                        Data identitas digunakan hanya untuk pemrosesan kunjungan dan autentikasi
                                        akses sesuai kebijakan PT Pupuk Kujang.
                                    </span>
                                </p>
                            </div>

                            <div className="flex justify-between items-center mt-6 pt-6 border-t border-gray-100">
                                <Button
                                    variant="outline"
                                    onClick={() => setPosisiHalaman(2)}
                                    disabled={sedangLoading}
                                >
                                    ← Sebelumnya
                                </Button>
                                <Button
                                    className="bg-green-600 text-white hover:bg-green-700 min-w-[150px] disabled:opacity-60"
                                    onClick={handleSubmit}
                                    disabled={sedangLoading || !dataLengkap || !setujuData}
                                >
                                    {sedangLoading ? (
                                        "Mengirim..."
                                    ) : (
                                        <>
                                            Kirim Registrasi
                                            <Send className="w-4 h-4 ml-1.5" />
                                        </>
                                    )}
                                </Button>
                            </div>
                            <p className="text-[11px] text-gray-400 text-right mt-2 min-h-[16px]">
                                {!dataLengkap
                                    ? `Lengkapi ${dataKurang.length} data wajib terlebih dahulu.`
                                    : !setujuData
                                      ? "Centang pernyataan persetujuan untuk mengirim registrasi."
                                      : ""}
                            </p>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}