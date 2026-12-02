"use client";
import React, { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import dynamic from "next/dynamic";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
    SearchIcon, ScanLine, QrCode, LogIn, LogOut, Eye, Star, CreditCard,
    Camera, ShieldCheck, ShieldX, Wifi, MonitorPlay, IdCard, Scan
} from "lucide-react";
import { FaCrown, } from "react-icons/fa";
import { Check, ChevronsUpDown } from "lucide-react";
import { cn } from "@/lib/utils"; 
import {
    Command,
    CommandEmpty,
    CommandGroup,
    CommandInput,
    CommandItem,
    CommandList,
} from "@/components/ui/command";
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from "@/components/ui/popover";
import { UsersRound, ChevronDown, ChevronRight, FileText } from "lucide-react";
import VerifikasiGate, { type GateLokasi, LABEL_GATE } from "./VerifikasiGate";
import ScanTamuDialog from "./ScanTamuDialog";
import { labelStatusTamu } from "@/lib/label-status";
import type { ModeGate } from "@/lib/gate-transisi";
import { normalkanStatus, type StatusMentah } from "@/lib/gate-transisi";

const DAFTAR_GEDUNG: string[] = [
    "Gedung Pusat Administrasi (GPA)",
    "Gedung Diklat",
    "Pabrik 1A",
    "Pabrik 1B",
    "Gedung MO",
    "Gedung LC",
];

interface Karyawan {
    id: string; 
    nama: string;
    dept: string;
    gedung: string;
}

const DATA_KARYAWAN: Record<string, { bet: string; nama: string; dept: string }[]> = {
    "Gedung Pusat Administrasi (GPA)": [
        { bet: "PKC-101", nama: "Riza Ilhamsyah", dept: "TI" },
        { bet: "PKC-102", nama: "Susi", dept: "Keuangan" },
    ],
    "Gedung Diklat": [
        { bet: "PKC-201", nama: "Yoyo", dept: "Agrosolution" },
        { bet: "PKC-202", nama: "Mumun", dept: "Sekretaris" },
    ],
    "Pabrik 1A": [
        { bet: "PKC-301", nama: "Junaedi", dept: "Produksi" },
    ],
};

const SEMUA_KARYAWAN: Karyawan[] = Object.entries(DATA_KARYAWAN).flatMap(([gedung, list]) => 
    list.map((karyawan) => ({ 
        id: karyawan.bet, 
        nama: karyawan.nama, 
        dept: karyawan.dept, 
        gedung 
    }))
);

const DUMMY_TAMU: any[] = [
    {
        id: 1,
        namaTamu: "Ahmad Fauzan",
        asalInstansi: "PT PLN Persero",
        email: "ahmad.fauzan@pln.co.id",
        noTelp: "081234567890",
        nik: "3215012305900001",
        ktpUrl: "https://placehold.co/400x250/e2e8f0/475569?text=KTP+Ahmad+Fauzan",
        selfieUrl: "https://placehold.co/200x200/dbeafe/1e40af?text=Selfie+AF",
        karyawanDituju: "Riza Ilhamsyah",
        departemen: "Departemen IT",
        gedungTujuan: "Gedung Pusat Administrasi (GPA)",
        tujuanKunjungan: "Rapat koordinasi proyek digitalisasi sistem keamanan pabrik",
        waktuCheckIn: new Date(Date.now() + 1 * 3600000).toISOString(),
        waktuCheckOut: new Date(Date.now() + 5 * 3600000).toISOString(),
        statusKunjungan: "Menunggu",
        aksesAktif: "",
        nfcId: "",
        anggotaRombongan: [],
        riwayatTap: [],
    },
    {
        id: 2,
        namaTamu: "Siti Nurhaliza",
        asalInstansi: "Kementerian Perindustrian",
        email: "siti.nurhaliza@kemenperin.go.id",
        noTelp: "085612345678",
        nik: "3175024407880002",
        ktpUrl: "https://placehold.co/400x250/e2e8f0/475569?text=KTP+Siti+Nurhaliza",
        selfieUrl: "https://placehold.co/200x200/fce7f3/9d174d?text=Selfie+SN",
        karyawanDituju: "Susi",
        departemen: "Departemen Keuangan",
        gedungTujuan: "Gedung Pusat Administrasi (GPA)",
        tujuanKunjungan: "Audit keuangan tahunan",
        waktuCheckIn: new Date(Date.now() - 2 * 3600000).toISOString(),
        waktuCheckOut: new Date(Date.now() + 4 * 3600000).toISOString(),
        statusKunjungan: "Check-in",
        aksesAktif: "Gate Utama, Parkir Gedung Pusat Administrasi (GPA)",
        nfcId: "NFC-A2B3C4",
        anggotaRombongan: [
            {
                nama: "Bambang Sutrisno",
                email: "bambang.s@kemenperin.go.id",
                noTelp: "081298765432",
                nik: "3215013101850003",
            },
            {
                nama: "Dewi Anggraeni",
                email: "dewi.anggraeni@kemenperin.go.id",
                noTelp: "087812345678",
                nik: "3275015506920004",
            },
        ],
        riwayatTap: [
            { lokasiGate: "Gate Utama (Masuk)", waktuTap: new Date(Date.now() - 2 * 3600000).toISOString(), jenisTap: "IN" },
        ],
    },
    {
        id: 3,
        namaTamu: "Rizky Pratama",
        asalInstansi: "PT Pertamina (Persero)",
        email: "rizky.pratama@pertamina.com",
        noTelp: "082145678901",
        nik: "3201011204950005",
        ktpUrl: "https://placehold.co/400x250/e2e8f0/475569?text=KTP+Rizky+Pratama",
        selfieUrl: "https://placehold.co/200x200/dcfce7/166534?text=Selfie+RP",
        karyawanDituju: "Junaedi",
        departemen: "Departemen Produksi",
        gedungTujuan: "Pabrik 1A",
        tujuanKunjungan: "Inspeksi bersama terkait pengiriman bahan baku pupuk",
        waktuCheckIn: new Date(Date.now() - 3 * 3600000).toISOString(),
        waktuCheckOut: new Date(Date.now() + 2 * 3600000).toISOString(),
        statusKunjungan: "Check-in Area",
        aksesAktif: "Gate Utama, Parkir Pabrik 1A, Lobby Pabrik 1A",
        nfcId: "NFC-D5E6F7",
        anggotaRombongan: [],
        riwayatTap: [
            { lokasiGate: "Gate Utama (Masuk)", waktuTap: new Date(Date.now() - 3 * 3600000).toISOString(), jenisTap: "IN" },
            { lokasiGate: "Lobby Pabrik 1A (Masuk)", waktuTap: new Date(Date.now() - 2.5 * 3600000).toISOString(), jenisTap: "IN" },
        ],
    },
    {
        id: 4,
        namaTamu: "Diana Kusuma",
        asalInstansi: "Universitas Padjadjaran",
        email: "diana.kusuma@unpad.ac.id",
        noTelp: "089912345678",
        nik: "3204016708970006",
        ktpUrl: "https://placehold.co/400x250/e2e8f0/475569?text=KTP+Diana+Kusuma",
        selfieUrl: "https://placehold.co/200x200/fef3c7/92400e?text=Selfie+DK",
        karyawanDituju: "Yoyo",
        departemen: "Departemen Riset & Pengembangan",
        gedungTujuan: "Gedung Diklat",
        tujuanKunjungan: "Penelitian kolaboratif teknologi pupuk organik",
        waktuCheckIn: new Date(Date.now() - 1 * 3600000).toISOString(),
        waktuCheckOut: new Date(Date.now() + 3 * 3600000).toISOString(),
        statusKunjungan: "Check-in",
        aksesAktif: "Gate Utama, Parkir Gedung Diklat",
        nfcId: "NFC-G8H9I0",
        anggotaRombongan: [
            {
                nama: "Fajar Hidayat",
                email: "fajar.h@unpad.ac.id",
                noTelp: "081356789012",
                nik: "3204011501000007",
            },
            {
                nama: "Lestari Wulandari",
                email: "lestari.w@unpad.ac.id",
                noTelp: "085678901234",
                nik: "3204014203990008",
            },
            {
                nama: "Andi Saputra",
                email: "andi.saputra@unpad.ac.id",
                noTelp: "087890123456",
                nik: "3204010907980009",
            },
        ],
        riwayatTap: [
            { lokasiGate: "Gate Utama (Masuk)", waktuTap: new Date(Date.now() - 1 * 3600000).toISOString(), jenisTap: "IN" },
        ],
    },
    {
        id: 5,
        namaTamu: "Hendra Wijaya",
        asalInstansi: "PT Semen Indonesia",
        email: "hendra.wijaya@semenindonesia.com",
        noTelp: "081567890123",
        nik: "3578012506880010",
        ktpUrl: "https://placehold.co/400x250/e2e8f0/475569?text=KTP+Hendra+Wijaya",
        selfieUrl: "https://placehold.co/200x200/ede9fe/5b21b6?text=Selfie+HW",
        karyawanDituju: "Mumun",
        departemen: "Departemen Logistik",
        gedungTujuan: "Gedung Diklat",
        tujuanKunjungan: "Negosiasi kontrak pengiriman bahan baku",
        waktuCheckIn: new Date(Date.now() - 6 * 3600000).toISOString(),
        waktuCheckOut: new Date(Date.now() - 1 * 3600000).toISOString(),
        statusKunjungan: "Check-out",
        aksesAktif: "Gate Utama, Parkir Gedung Diklat",
        nfcId: "NFC-J1K2L3",
        aktualCheckOut: new Date(Date.now() - 0.5 * 3600000).toISOString(),
        anggotaRombongan: [],
        riwayatTap: [
            { lokasiGate: "Gate Utama (Masuk)", waktuTap: new Date(Date.now() - 6 * 3600000).toISOString(), jenisTap: "IN" },
            { lokasiGate: "Lobby Gedung Diklat (Masuk)", waktuTap: new Date(Date.now() - 5.5 * 3600000).toISOString(), jenisTap: "IN" },
            { lokasiGate: "Lobby Gedung Diklat (Keluar)", waktuTap: new Date(Date.now() - 1 * 3600000).toISOString(), jenisTap: "OUT" },
            { lokasiGate: "Gate Utama (Keluar)", waktuTap: new Date(Date.now() - 0.5 * 3600000).toISOString(), jenisTap: "OUT" },
        ],
    },
    {
        id: 6,
        isVip: true,
        tipeTamu: "vip",
        namaTamu: "Dr. Ir. Surya Atmaja",
        asalInstansi: "Kementerian BUMN",
        email: "",
        noTelp: "081200001111",
        gedungTujuan: "VIP",
        tujuanKunjungan: "Kunjungan kerja evaluasi kinerja BUMN sektor pupuk",
        statusKunjungan: "Check-in Area",
        aksesAktif: "Gate Utama, Gate Parkir, GPA, Gedung Diklat, Pabrik 1A",
        nfcId: "NFC-VIP-001",
        jumlahAnggota: 3,
        anggotaRombongan: [],
        riwayatTap: [
            { lokasiGate: "Gate Utama (Masuk)", waktuTap: new Date(Date.now() - 2 * 3600000).toISOString(), jenisTap: "IN" },
            { lokasiGate: "Lobby GPA (Masuk)", waktuTap: new Date(Date.now() - 1.5 * 3600000).toISOString(), jenisTap: "IN" },
        ],
    },
    {
        id: 7,
        namaTamu: "Mega Putri Lestari",
        asalInstansi: "PT Telkom Indonesia",
        email: "mega.putri@telkom.co.id",
        noTelp: "082298765432",
        nik: "3273015502960011",
        ktpUrl: "https://placehold.co/400x250/e2e8f0/475569?text=KTP+Mega+Putri",
        selfieUrl: "https://placehold.co/200x200/fce7f3/9d174d?text=Selfie+MP",
        karyawanDituju: "Riza Ilhamsyah",
        departemen: "Departemen IT",
        gedungTujuan: "Gedung Pusat Administrasi (GPA)",
        tujuanKunjungan: "Instalasi dan konfigurasi jaringan fiber optic baru",
        waktuCheckIn: new Date(Date.now() + 2 * 3600000).toISOString(),
        waktuCheckOut: new Date(Date.now() + 8 * 3600000).toISOString(),
        statusKunjungan: "Menunggu",
        aksesAktif: "",
        nfcId: "",
        anggotaRombongan: [
            {
                nama: "Rudi Hartono",
                email: "rudi.h@telkom.co.id",
                noTelp: "081345678901",
                nik: "3273010804910012",
            },
        ],
        riwayatTap: [],
    },
];

const Scanner = dynamic(
    () => import("@yudiel/react-qr-scanner").then((mod) => mod.Scanner),
    {
        ssr: false,
        loading: () => (
            <div className="h-full w-full bg-black flex items-center justify-center text-white text-xs">
                Menyiapkan Kamera...
            </div>
        ),
    }
);

function InfoRow({ label, nilai }: { label: string; nilai?: any }) {
    return (
        <div className="flex justify-between text-sm py-1.5 gap-2 border-b border-gray-100 last:border-0">
            <span className="text-gray-500 shrink-0">{label}</span>
            <span className="font-medium text-right text-gray-800">{nilai || "-"}</span>
        </div>
    );
}

function StatusBadge({ status }: { status: string }) {
    const map: Record<string, { bg: string; label: string }> = {
        "Menunggu":       { bg: "bg-yellow-100 text-yellow-800 ring-yellow-300", label: "Menunggu" },
        "Menunggu Gate Utama": { bg: "bg-yellow-100 text-yellow-800 ring-yellow-300", label: "Menunggu Gate" },
        "Check-in":       { bg: "bg-blue-100 text-blue-800 ring-blue-300",   label: "Check-in" },
        "Check-in Area":  { bg: "bg-green-100 text-green-800 ring-green-300", label: "Di Dalam Area" },
        "Check-out":      { bg: "bg-red-100 text-red-800 ring-red-300",       label: "Check-out" },
    };
    const cfg = map[status] ?? { bg: "bg-gray-100 text-gray-700 ring-gray-300", label: status };
    return (
        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold ring-1 ${cfg.bg}`}>
            {cfg.label}
        </span>
    );
}

function fmtDt(val?: string) {
    if (!val) return "-";
    const d = new Date(val);
    if (isNaN(d.getTime())) return val;
    // timeZone Asia/Jakarta eksplisit agar hasil format di Node (server) dan
    // di browser (client) identik — jangan mengandalkan locale default Node.
    return d.toLocaleString("id-ID", {
        day: "2-digit", month: "short", year: "numeric",
        hour: "2-digit", minute: "2-digit",
        timeZone: "Asia/Jakarta",
    });
}

function hitungKeterlambatan(waktuCheckOut?: string): string | null {
    if (!waktuCheckOut) return null;
    const rencana = new Date(waktuCheckOut);
    const sekarang = new Date();
    if (sekarang <= rencana) return null; // belum terlambat

    const selisihMs = sekarang.getTime() - rencana.getTime();
    const totalMenit = Math.floor(selisihMs / (1000 * 60));
    const totalJam   = Math.floor(totalMenit / 60);
    const totalHari  = Math.floor(totalJam / 24);

    if (totalHari >= 1) {
        const sisaJam = totalJam % 24;
        return sisaJam > 0
            ? `Terlambat ${totalHari} hari ${sisaJam} jam`
            : `Terlambat ${totalHari} hari`;
    }
    if (totalJam >= 1) {
        const sisaMenit = totalMenit % 60;
        return sisaMenit > 0
            ? `Terlambat ${totalJam} jam ${sisaMenit} menit`
            : `Terlambat ${totalJam} jam`;
    }
    return `Terlambat ${totalMenit} menit`;
}

export default function SatpamDashboard() {
    // Alur gate terpadu (Fase 3): satu endpoint /api/gate/scan menangani semua
    // mode, dipilih di dropdown di header. Lokasi gedung hanya relevan untuk
    // AREA/LOBBY; dibiarkan null saat UTAMA.
    const [modeGate, setModeGate] = useState<ModeGate>("UTAMA");
    const [gedungGate, setGedungGate] = useState<string>("");
    const [daftarGedung, setDaftarGedung] = useState<string[]>([]);
    const [scanDialogOpen, setScanDialogOpen] = useState(false);
    const [aksiScanDipilih, setAksiScanDipilih] = useState<"CHECKIN" | "CHECKOUT">("CHECKIN");
    // Kompat kolom filter lama: dashboard tabel memfilter berdasarkan mode AREA/LOBBY.
    const roleSatpam = modeGate === "UTAMA" ? "gateUtama" : "area";
    const lokasiArea = gedungGate;
    const [searchQuery, setSearchQuery] = useState("");
    const [stepScan, setStepScan]       = useState(1);
    const [modalAction, setModalAction] = useState<"checkin" | "checkout" | "detail" | "scan_checkout" | "checkout_confirm" | null>(null);
    const [tamuTerpilih, setTamuTerpilih] = useState<any>(null);
    const [selectedGedung, setSelectedGedung] = useState<string>(""); 
    const [aksesTambahan, setAksesTambahan] = useState<string[]>([]);
    const [selectedKaryawan, setSelectedKaryawan] = useState("");
    const [uidNfc, setUidNfc] = useState("");
    const [tiketTokenScan, setTiketTokenScan] = useState<string | null>(null);
    const [faceVerifStatus, setFaceVerifStatus] = useState<"waiting" | "scanning" | "matched" | "not_matched">("waiting");
    const [aksesLepas, setAksesLepas] = useState({ gateUtama: true, gateParkir: true, gateLobby: true });
    // Initial state WAJIB sama persis di server & client agar tidak ada
    // hydration mismatch. DUMMY_TAMU dulu memakai Date.now() di level modul,
    // sehingga waktu antara eksekusi server dan client bergeser beberapa detik
    // dan membuat kolom waktu di tabel OverviewRow mismatch lalu tabel kosong.
    const [dataTamu, setDataTamu]     = useState<any[]>([]);
    const [isLoading, setIsLoading]   = useState(false);
    const [stepVip, setStepVip] = useState(1);
    const [instansiVip, setInstansiVip] = useState("");
    const [tujuanVip, setTujuanVip] = useState("");
    const [noTelpVip, setNoTelpVip] = useState("");
    const [departemenVip, setDepartemenVip] = useState("");
    const [waktuKunjunganVip, setWaktuKunjunganVip] = useState("");
    const [daftarDepartemenVip, setDaftarDepartemenVip] = useState<{ nama: string; gedung: string }[]>([]);
    const [jumlahAnggotaVip, setJumlahAnggotaVip] = useState<number>(0);
    const [isModalVipOpen, setIsModalVipOpen] = useState(false);
    const [isLoadingVip, setIsLoadingVip]     = useState(false);
    const [formVip, setFormVip] = useState({ namaTamu: "", asalInstansi: "", tujuan: "" });
    const [openCombobox, setOpenCombobox] = useState(false);
    const [selectedDepartemen, setSelectedDepartemen] = useState<string>("");
    const [selectedKaryawanId, setSelectedKaryawanId] = useState<string | null>(null);
    const [gedungAutoFill, setGedungAutoFill] = useState<string>("");
    const [aksesBeri, setAksesBeri] = useState({
        gateUtama: false,
        gateParkir: false,
        gpa: false,
        diklat: false,
        pabrik1a: false,
        pabrik1b: false,
        mo: false,
        lc: false
    });

    const formatTanggalJam = (dateString: Date | string | null | undefined) => {
        if (!dateString) return "-";
        const date = new Date(dateString);
        return date.toLocaleString("id-ID", {
            day: "numeric",
            month: "long",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
        }).replace(/\./g, ':'); 
    };

    // Ambil daftar gedung dari master departemen (nilai unik Departemen.gedung)
    // sehingga sinkron dengan Tamu.gedungTujuan yang disetel saat registrasi.
    useEffect(() => {
        let batal = false;
        fetch("/api/departemen")
            .then((r) => r.json())
            .then((d) => {
                if (batal || !d?.ok || !Array.isArray(d.data)) return;
                const unik = Array.from(
                    new Set(d.data.map((x: { gedung?: string }) => (x?.gedung ?? "").trim()).filter(Boolean))
                ) as string[];
                setDaftarGedung(unik);
            })
            .catch(() => {});
        return () => { batal = true; };
    }, []);

    const fetchTamu = async () => {
        try {
            const res = await fetch("/api/satpam/tamu");
            const json = await res.json();
            if (json.data && json.data.length > 0) {
                setDataTamu(json.data);
            } else {
                setDataTamu(DUMMY_TAMU);
            }
        } catch (e) {
            console.error("Error fetching tamu, menggunakan data dummy:", e);
            setDataTamu(DUMMY_TAMU);
        } finally {
            setIsLoading(false);
        }
    };

    useEffect(() => { fetchTamu(); }, []);

    useEffect(() => {
        const interval = setInterval(() => {
            setDataTamu((prev) => [...prev]);
        }, 60_000);
        return () => clearInterval(interval);
    }, []);
    
    const updateStatusTamu = async (
        id: any, 
        status: string, 
        uidCard: string | undefined, 
        log: string, 
        waktu: string, 
        dataTambahan?: any
    ) => {
        setDataTamu((prev) => 
            prev.map((t) => t.id === id ? { ...t, statusKunjungan: status, ...dataTambahan } : t)
        );
        try {
            const res = await fetch("/api/satpam/update-status", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    id, 
                    statusKunjungan: status, 
                    uidNfc: uidCard, 
                    lokasiTap: log, 
                    waktuAktual: waktu, 
                    ...dataTambahan
                }),
            });
            if (!res.ok) {
                const err = await res.json();
                throw new Error(err.message || "Gagal update");
            }
            await fetchTamu(); 
        } catch (e: any) {
            alert("Error: " + e.message);
        } finally {
            tutupModal();
        }
    };

    const tutupModal = () => {
        setModalAction(null);
        setTamuTerpilih(null);
        setStepScan(1);
        setSelectedGedung("");
        setSelectedKaryawan("");
        setUidNfc("");
        setTiketTokenScan(null);
        setAksesBeri({ gateUtama: true, gateParkir: true, gpa: false, diklat: false, pabrik1a: false, pabrik1b: false, mo: false, lc: false });
        setAksesLepas({ gateUtama: true, gateParkir: true, gateLobby: true });
        setFaceVerifStatus("waiting");
    };

    const formatIdTamu = (id: any, isVip?: boolean) => {
        if (!id) return "-";
        const nomorFormat = String(id).padStart(4, "0");
        return isVip ? `VIP-${nomorFormat}` : `PKC-${nomorFormat}`;
    };

    const handleDaftarVip = async () => {
        if (!uidNfc) {
            alert("Harap tap kartu NFC VIP terlebih dahulu!");
            return;
        }
        try {
            setIsLoadingVip(true);
            const aksesArr = [];
            if (aksesBeri.gateUtama) aksesArr.push("Gate Utama");
            if (aksesBeri.gateParkir) aksesArr.push("Gate Parkir");
            if (aksesBeri.gpa) aksesArr.push("GPA");
            if (aksesBeri.diklat) aksesArr.push("Gedung Diklat");
            if (aksesBeri.pabrik1a) aksesArr.push("Pabrik 1A");
            if (aksesBeri.pabrik1b) aksesArr.push("Pabrik 1B");
            if (aksesBeri.mo) aksesArr.push("Gedung MO");
            if (aksesBeri.lc) aksesArr.push("Gedung LC");
            const finalAkses = aksesArr.join(", ") || "Gate Utama";

            const res = await fetch("/api/satpam/tamu-vip", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    asalInstansi: instansiVip,
                    tujuanKunjungan: tujuanVip,
                    noTelp: noTelpVip,
                    departemen: departemenVip,
                    waktuKunjungan: waktuKunjunganVip || null,
                    aksesAktif: finalAkses,
                    nfcId: uidNfc,
                    jumlahTamu: jumlahAnggotaVip
                }),
            });
            const dataRes = await res.json();
            if (res.ok && dataRes.data) {
                setIsModalVipOpen(false);
                setInstansiVip("");
                setTujuanVip("");
                setNoTelpVip("");
                setDepartemenVip("");
                setWaktuKunjunganVip("");
                setUidNfc("");
                setStepVip(1);
                setJumlahAnggotaVip(0);
                setAksesBeri({
                    gateUtama: false, gateParkir: false, gpa: false, diklat: false,
                    pabrik1a: false, pabrik1b: false, mo: false, lc: false
                });
                window.location.reload();
            } else {
                alert("Gagal simpan VIP: " + (dataRes.message || "Cek terminal"));
            }
        } catch (err) {
            console.error("Error VIP:", err);
            alert("Error jaringan!");
        } finally {
            setIsLoadingVip(false);
        }
    };

    const filteredTamu = Array.isArray(dataTamu)
    ? dataTamu.filter((tamu) => {
        if (!tamu) return false;
        const matchesSearch = tamu.namaTamu?.toLowerCase().includes(searchQuery.toLowerCase()) ?? true;
        const st = tamu.statusKunjungan || "";

        // Kanonik status: handle enum baru DI_KAWASAN/DI_AREA_TUJUAN/
        // MENUNGGU_CHECKIN/MENUNGGU_CHECKOUT_UTAMA + enum lama (via normalkanStatus).
        const { status: stKanonik } = normalkanStatus(
            (tamu.statusAkses ?? "MENUNGGU_PERSETUJUAN") as StatusMentah,
            null
        );
        const selesai = stKanonik === "SELESAI" || st === "Check-out" || st === "Selesai";
        const dibatal = stKanonik === "DITOLAK" || stKanonik === "DIBATALKAN";

        let isCheckOutHariIni = false;
        const checkOutTime = tamu.aktualCheckOut || tamu.waktuCheckOut;
        if (selesai && checkOutTime) {
            const tglCheckOut = new Date(checkOutTime).toDateString();
            const tglHariIni = new Date().toDateString();
            isCheckOutHariIni = tglCheckOut === tglHariIni;
        }

        // Semua status "aktif" ditampilkan; SELESAI/Check-out hanya tampil
        // bila check-out-nya hari ini (filter retensi satpam).
        const aktif =
            stKanonik === "MENUNGGU_PERSETUJUAN" ||
            stKanonik === "MENUNGGU_CHECKIN" ||
            stKanonik === "DI_KAWASAN" ||
            stKanonik === "DI_AREA_TUJUAN" ||
            stKanonik === "MENUNGGU_CHECKOUT_UTAMA";
        const matchesStatus = aktif || (selesai && isCheckOutHariIni);

        if (dibatal) return false;
        if (selesai && !isCheckOutHariIni) {
            return false;
        }
        
        if (roleSatpam === "area") {
            const isTujuanUtama = tamu.gedungTujuan === lokasiArea;
            const isVipGedungIni = (tamu.tipeTamu === "vip" || tamu.isVip) && tamu.gedungTujuan === lokasiArea;
            const aksesStr = String(tamu.aksesAktif || "").toLowerCase();
            const areaCari = lokasiArea.toLowerCase().trim();
            let isAksesTambahan = false;
            if (aksesStr) {
                const listAkses = aksesStr.split(",").map(s => s.trim());
                isAksesTambahan = listAkses.some(akses => 
                    areaCari.includes(akses) || akses.includes(areaCari)
                );
            }
            return matchesSearch && matchesStatus && (isTujuanUtama || isVipGedungIni || isAksesTambahan);
        }
        return matchesSearch && matchesStatus;
    })
    : [];

    return (
        <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 p-4 md:p-6">
            <div className="mx-auto max-w-[1600px] bg-white rounded-2xl shadow-lg border border-slate-200 overflow-hidden">
                <div className="border-b border-slate-200 bg-slate-50 px-6 py-4 flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h1 className="text-xl font-bold text-slate-900">
                            Dashboard Security
                        </h1>
                        <p className="text-sm text-slate-500 mt-0.5">
                            Mode: <span className="font-semibold text-slate-700">
                                {modeGate === "UTAMA"
                                    ? "Gate Utama"
                                    : `${modeGate === "AREA" ? "Area" : "Lobby"} ${gedungGate || "— pilih gedung —"}`}
                            </span>
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 bg-white border border-slate-200 rounded-lg px-3 py-2 shadow-sm">
                        <span className="text-xs text-slate-500 font-medium">Mode Gate:</span>
                        <select
                            className="h-7 text-xs rounded-md border border-slate-300 bg-white px-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                            value={modeGate}
                            onChange={(e) => setModeGate(e.target.value as ModeGate)}
                        >
                            <option value="UTAMA">Gate Utama</option>
                            <option value="AREA">Area Gedung</option>
                            <option value="LOBBY">Lobby Gedung</option>
                        </select>
                        {(modeGate === "AREA" || modeGate === "LOBBY") && (
                            <select
                                className="h-7 text-xs rounded-md border border-slate-300 bg-white px-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                                value={gedungGate}
                                onChange={(e) => setGedungGate(e.target.value)}
                            >
                                <option value="">— Pilih gedung —</option>
                                {daftarGedung.map((g) => <option key={g} value={g}>{g}</option>)}
                            </select>
                        )}
                    </div>
                </div>

                <div className="px-6 py-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100">
                    <div className="relative w-full sm:w-72">
                        <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                        <Input placeholder="Cari nama tamu…" className="pl-9 h-9 text-sm border-slate-300" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)}/>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        {roleSatpam === "gateUtama" && (
                            <Button 
                                className="h-9 bg-amber-500 hover:bg-amber-600 text-white text-sm" 
                                onClick={() => {
                                    setInstansiVip("");
                                    setTujuanVip("");
                                    setNoTelpVip("");
                                    setDepartemenVip("");
                                    setWaktuKunjunganVip("");
                                    setJumlahAnggotaVip(0);
                                    setUidNfc("");
                                    setAksesBeri({
                                        gateUtama: false,
                                        gateParkir: false, 
                                        gpa: false, 
                                        diklat: false, 
                                        pabrik1a: false, 
                                        pabrik1b: false, 
                                        mo: false, 
                                        lc: false 
                                    });
                                    setStepVip(1);
                                    setIsModalVipOpen(true);
                                    fetch("/api/departemen")
                                        .then((r) => r.json())
                                        .then((d) => { if (d?.ok && Array.isArray(d.data)) setDaftarDepartemenVip(d.data); })
                                        .catch(() => {});
                                }}
                            >
                                <FaCrown className="mr-2 h-4 w-4" /> Registrasi VIP 
                            </Button>
                        )}
                        <Button
                            className="h-9 bg-blue-600 hover:bg-blue-700 text-white text-sm disabled:opacity-60"
                            disabled={(modeGate === "AREA" || modeGate === "LOBBY") && !gedungGate}
                            onClick={() => { setAksiScanDipilih("CHECKIN"); setScanDialogOpen(true); }}
                        >
                            <ScanLine className="mr-2 h-4 w-4" /> Scan Check-in
                        </Button>
                        <Button
                            className="h-9 bg-orange-500 hover:bg-orange-600 text-white text-sm disabled:opacity-60"
                            disabled={(modeGate === "AREA" || modeGate === "LOBBY") && !gedungGate}
                            onClick={() => { setAksiScanDipilih("CHECKOUT"); setScanDialogOpen(true); }}
                        >
                            <ScanLine className="mr-2 h-4 w-4" /> Scan Check-out
                        </Button>
                    </div>
                </div>

                <div className="overflow-x-auto">
                    <Table>
                        <TableHeader>
                            <TableRow className="bg-slate-50 hover:bg-slate-50">
                                {["No", "ID Tamu", "Nama Tamu", "Instansi", "Email", "Rencana Kunjungan", "Tujuan Karyawan", "Check-in", "Check-out", "Status", "Aksi", "Detail"].map((h) => (
                                    <TableHead key={h} className="text-xs font-semibold text-slate-700 whitespace-nowrap px-3 py-3"> {h} </TableHead>
                                ))}
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {isLoading ? (
                                <TableRow><TableCell colSpan={13} className="text-center py-12 text-slate-400 animate-pulse"> Memuat data… </TableCell></TableRow>
                            ) : filteredTamu.length === 0 ? (
                                <TableRow><TableCell colSpan={13} className="text-center py-10 text-slate-400"> Tidak ada data tamu </TableCell></TableRow>
                            ) : (
                                filteredTamu.map((tamu, idx) => (
                                    <OverviewRow 
                                        key={tamu.id || idx} 
                                        item={tamu} 
                                        index={idx} 
                                        roleSatpam={roleSatpam}
                                        setTamuTerpilih={setTamuTerpilih}
                                        setStepScan={setStepScan}
                                        setModalAction={setModalAction}
                                        formatIdTamu={formatIdTamu}
                                    />
                                ))
                            )}
                        </TableBody>
                    </Table>
                </div>
            </div>

            <Dialog open={modalAction === "checkin"} onOpenChange={(open) => !open && tutupModal()}>
                <DialogContent className="sm:max-w-md p-0 overflow-hidden flex flex-col max-h-[90vh]">
                    <div className="bg-slate-50 px-6 py-4 border-b shrink-0">
                        <DialogTitle className="text-lg font-semibold">
                            {roleSatpam === "gateUtama" ? "Check-in Petugas Keamanan" : `Check-in Area (${lokasiArea})`}
                        </DialogTitle>
                        <p className="text-xs text-slate-500 mt-0.5">
                            {stepScan === 1 ? "Step 1 — Scan QR Tamu"
                                : stepScan === 2 ? "Step 2 — Konfirmasi Data"
                                : "Step 3 — Verifikasi Wajah & Beri Akses"}
                        </p>
                    </div>
                    <div className="p-6 overflow-y-auto flex-1 custom-scrollbar">
                        {stepScan === 1 && (
                            <div className="space-y-4 text-center">
                                <div className="aspect-square bg-black rounded-xl overflow-hidden border shadow-inner max-w-[280px] mx-auto">
                                    <Scanner onScan={async (result) => {
                                        if (!result) return;
                                        let rawQr = "";
                                        if (typeof result === "string") {
                                            rawQr = result;
                                        } else if (Array.isArray(result) && result.length > 0) {
                                            const resObj = result[0] as any;
                                            rawQr = resObj?.rawValue || resObj?.text || String(result[0]);
                                        } else if (result && typeof result === "object") {
                                            rawQr = (result as any).rawValue || (result as any).text || "";
                                        }
                                        rawQr = rawQr.trim();
                                        if (!rawQr) return;
                                        const scanMurni = rawQr
                                            .replace("PKC-", "")
                                            .replace("VIP-", "")
                                            .replace(/^0+/, "")
                                            .trim();
                                        try {
                                            const res = await fetch("/api/satpam/tamu");
                                            const json = await res.json();
                                            const dataTamuTerbaru = json.data || dataTamu;
                                            if (json.data) setDataTamu(json.data);
                                            const found = dataTamuTerbaru.find((t: any) => {
                                                if (!t) return false;
                                                const dbIdMurni = String(t.id || "").trim().replace(/^0+/, "");
                                                const dbNfcId = String(t.nfcId || "").trim();
                                                const dbToken = String(t.tiketToken || "").trim();
                                                return (dbToken && dbToken === rawQr) || dbIdMurni === scanMurni || String(t.id) === rawQr || dbNfcId === rawQr;
                                            });
                                            if (found) {
                                                setTamuTerpilih(found);
                                                // QR tiket berisi tiketToken; itulah yang dikirim ke /api/gate/verify.
                                                setTiketTokenScan(found.tiketToken || rawQr);
                                                setSelectedGedung(found.gedungTujuan || "");
                                                setTimeout(() => {
                                                    setSelectedKaryawan(found.karyawanDituju || "");
                                                }, 100);
                                                setStepScan(2);
                                            } else {
                                                // Tiket mungkin milik tamu yang tak ada di daftar hari ini —
                                                // server tetap bisa memverifikasi via tiketToken.
                                                setTiketTokenScan(rawQr);
                                                setTamuTerpilih(null);
                                                setStepScan(2);
                                            }
                                        } catch (err) {
                                            console.error("Gagal auto-refresh data tamu:", err);
                                            const found = dataTamu.find((t: any) => {
                                                if (!t) return false;
                                                const dbIdMurni = String(t.id || "").trim().replace(/^0+/, "");
                                                const dbToken = String(t.tiketToken || "").trim();
                                                return (dbToken && dbToken === rawQr) || dbIdMurni === scanMurni || String(t.id) === rawQr;
                                            });
                                            if (found) {
                                                setTamuTerpilih(found);
                                                setTiketTokenScan(found.tiketToken || rawQr);
                                                setSelectedGedung(found.gedungTujuan || "");
                                                setTimeout(() => {
                                                    setSelectedKaryawan(found.karyawanDituju || "");
                                                }, 100);
                                                setStepScan(2);
                                            } else {
                                                setTiketTokenScan(rawQr);
                                                setTamuTerpilih(null);
                                                setStepScan(2);
                                            }
                                        }
                                    }} />
                                </div>
                                <Button variant="outline" size="sm" className="text-[10px]"
                                    onClick={() => { if (dataTamu.length) { setTamuTerpilih(dataTamu[0]); setTiketTokenScan(dataTamu[0].tiketToken || null); } setStepScan(2); }}>
                                    (Dev) Lewati Scan
                                </Button>
                            </div>
                        )}

                        {stepScan === 2 && roleSatpam === "gateUtama" && (
                            <div className="space-y-5 pb-6">
                                <div className="bg-blue-50 p-4 rounded-xl border border-blue-100 space-y-1">
                                    <InfoRow label="ID Tamu" nilai={formatIdTamu(tamuTerpilih?.id, tamuTerpilih?.gedungTujuan === "VIP")} />
                                    <InfoRow label="Nama Lengkap" nilai={tamuTerpilih?.namaTamu || "-"} />
                                    <InfoRow label="Instansi/Asal" nilai={tamuTerpilih?.asalInstansi || "-"} />
                                    <InfoRow label="Email" nilai={tamuTerpilih?.email || "-"} />
                                    <InfoRow label="NIK" nilai={tamuTerpilih?.nik || tamuTerpilih?.noKtp || "-"} />
                                    <InfoRow label="No. Handphone" nilai={tamuTerpilih?.noTelp || "-"} />
                                    <InfoRow label="Tujuan" nilai={tamuTerpilih?.tujuanKunjungan || "-"} />
                                    <InfoRow label="Karyawan Dituju" nilai={tamuTerpilih?.karyawanDituju || "-"} />
                                    <InfoRow label="Dept. Tujuan" nilai={tamuTerpilih?.departemen || "-"} />
                                    <div className="border-t border-blue-200 my-2 pt-2"></div>
                                    <InfoRow
                                        label="Waktu Kunjungan"
                                        nilai={`${formatTanggalJam(tamuTerpilih?.waktuCheckIn)} s/d ${formatTanggalJam(tamuTerpilih?.waktuCheckOut)}`}
                                    />
                                    {(tamuTerpilih?.ktpUrl || tamuTerpilih?.fotoKtp || tamuTerpilih?.selfieUrl || tamuTerpilih?.fotoSelfie || tamuTerpilih?.suratTugasPath) && (
                                        <div className="pt-3 border-t border-blue-200 mt-2">
                                            <p className="font-bold text-blue-700 mb-2 text-[11px] uppercase tracking-wider">Dokumen Identitas</p>
                                            {tamuTerpilih?.suratTugasPath && (
                                                <a href={`/api/berkas/${tamuTerpilih.suratTugasPath}`} target="_blank" rel="noopener noreferrer" className="mb-2 inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-blue-700 hover:bg-blue-50">
                                                    <FileText className="h-3.5 w-3.5" /> Lihat Surat Tugas
                                                </a>
                                            )}
                                            <div className="grid grid-cols-2 gap-3">
                                                <div className="text-center">
                                                    <p className="text-[10px] text-slate-500 mb-1.5 font-medium">Foto KTP</p>
                                                    {(tamuTerpilih?.ktpUrl || tamuTerpilih?.fotoKtp) ? (
                                                        <img src={tamuTerpilih.ktpUrl || tamuTerpilih.fotoKtp} alt="KTP" className="w-full h-20 object-cover rounded-lg border border-blue-200 bg-white" />
                                                    ) : (
                                                        <div className="w-full h-20 rounded-lg bg-slate-100 border border-dashed border-slate-300 flex items-center justify-center">
                                                            <IdCard className="h-6 w-6 text-slate-300" />
                                                        </div>
                                                    )}
                                                </div>
                                                <div className="text-center">
                                                    <p className="text-[10px] text-slate-500 mb-1.5 font-medium">Foto Selfie</p>
                                                    {(tamuTerpilih?.selfieUrl || tamuTerpilih?.fotoSelfie) ? (
                                                        <img src={tamuTerpilih.selfieUrl || tamuTerpilih.fotoSelfie} alt="Selfie" className="w-16 h-20 object-cover rounded-lg border-2 border-blue-300 mx-auto" />
                                                    ) : (
                                                        <div className="w-16 h-20 rounded-lg bg-slate-100 border border-dashed border-slate-300 flex items-center justify-center mx-auto">
                                                            <Camera className="h-6 w-6 text-slate-300" />
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                    {tamuTerpilih?.anggotaRombongan && tamuTerpilih.anggotaRombongan.length > 0 && (
                                        <div className="pt-2 border-t border-blue-200 mt-2">
                                            <p className="font-bold text-blue-700 mb-1 text-[11px] uppercase tracking-wider">Anggota Rombongan ({tamuTerpilih.anggotaRombongan.length} Orang):</p>
                                            <div className="max-h-28 overflow-y-auto space-y-1 bg-white p-2 rounded border border-blue-100 text-[11px]">
                                                {tamuTerpilih.anggotaRombongan.map((ang: any, i: number) => (
                                                    <div key={i} className="text-slate-700 flex justify-between py-0.5 border-b border-slate-50 last:border-0">
                                                        <span className="font-medium">{i + 1}. {ang.nama}</span>
                                                        <span className="text-slate-400 font-mono text-[10px]">{ang.noTelp || ang.email || "-"}</span>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </div>
                                <div className="space-y-4">
                                    <div className="space-y-1.5 mt-2">
                                        <Label>Cari Karyawan Dituju</Label>
                                        <Popover open={openCombobox} onOpenChange={setOpenCombobox}>
                                            <PopoverTrigger asChild>
                                                <Button
                                                    variant="outline" role="combobox" aria-expanded={openCombobox} className="w-full justify-between font-normal text-left">
                                                    {selectedKaryawan 
                                                        ? `${selectedKaryawan} - ${selectedDepartemen}` 
                                                        : "Ketik nama karyawan..."}
                                                    <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                                                </Button>
                                            </PopoverTrigger>
                                            <PopoverContent className="w-[400px] p-0" align="start">
                                                <Command>
                                                    <CommandInput placeholder="Cari nama atau departemen..." />
                                                    <CommandList>
                                                        <CommandEmpty>Karyawan tidak ditemukan.</CommandEmpty>
                                                        <CommandGroup>
                                                            {SEMUA_KARYAWAN.map((karyawan) => (
                                                                <CommandItem 
                                                                    key={karyawan.id} 
                                                                    value={`${karyawan.nama} ${karyawan.dept} ${karyawan.gedung}`} 
                                                                    onSelect={() => {
                                                                        setSelectedKaryawan(karyawan.nama);
                                                                        setSelectedDepartemen(karyawan.dept);
                                                                        setSelectedKaryawanId(karyawan.id);
                                                                        setSelectedGedung(karyawan.gedung); 
                                                                        setOpenCombobox(false);
                                                                    }}
                                                                >
                                                                    <Check className={cn("mr-2 h-4 w-4", selectedKaryawan === karyawan.nama ? "opacity-100" : "opacity-0")} />
                                                                    <div className="flex flex-col">
                                                                        <span>{karyawan.nama} - <span className="font-semibold">{karyawan.dept}</span></span>
                                                                        <span className="text-[10px] text-muted-foreground">{karyawan.gedung}</span>
                                                                    </div>
                                                                </CommandItem>
                                                            ))}
                                                        </CommandGroup>
                                                    </CommandList>
                                                </Command>
                                            </PopoverContent>
                                        </Popover>
                                    </div>
                                    {selectedKaryawan && (
                                        <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                                            <Label className="text-xs font-bold text-slate-500 mb-2 block">DATA KARYAWAN TERPILIH</Label>
                                            <div className="grid grid-cols-2 gap-3">
                                                <div>
                                                    <Label className="text-[10px] text-slate-400">Departemen</Label>
                                                    <Input value={selectedDepartemen} readOnly className="h-8 bg-slate-100 text-xs font-medium focus-visible:ring-0 cursor-default"/>
                                                </div>
                                                <div>
                                                    <Label className="text-[10px] text-slate-400">ID Karyawan</Label>
                                                    <Input value={selectedKaryawanId || "-"} readOnly className="h-8 bg-slate-100 text-xs font-mono text-blue-600 focus-visible:ring-0 cursor-default"/>
                                                </div>
                                            </div>
                                            <p className="text-[11px] text-blue-600 mt-2 italic">
                                                *Data ini akan otomatis tercatat sebagai penanggung jawab kunjungan.
                                            </p>
                                        </div>
                                    )}
                                    <div className="space-y-2 max-h-40 overflow-y-auto border p-2 rounded bg-slate-50">
                                    {DAFTAR_GEDUNG.map((gedung, idx) => {
                                        const isGedungUtama = selectedGedung === gedung;
                                        return (
                                            <div key={idx} className="flex items-center space-x-2 py-1 border-b last:border-0 border-slate-100">
                                                <Checkbox 
                                                    id={`gd-${idx}`}
                                                    checked={isGedungUtama || aksesTambahan.includes(gedung)}
                                                    disabled={isGedungUtama}
                                                    onCheckedChange={(checked) => {
                                                        if (isGedungUtama) return; 
                                                        if (checked) {
                                                            setAksesTambahan([...aksesTambahan, gedung]);
                                                        } else {
                                                            setAksesTambahan([...aksesTambahan.filter(g => g !== gedung)]);
                                                        }
                                                    }}
                                                />
                                                <label 
                                                    htmlFor={`gd-${idx}`} 
                                                    className={`text-xs font-medium cursor-pointer ${isGedungUtama ? "text-blue-600 font-bold" : "text-slate-700"}`}
                                                >
                                                    {gedung} {isGedungUtama && <span className="text-[10px] text-blue-500 bg-blue-50 px-1.5 py-0.2 rounded border border-blue-200 ml-1">Tujuan Utama</span>}
                                                </label>
                                            </div>
                                        );
                                    })}
                                </div>
                                </div>
                                <div className="flex gap-2">
                                    <Button variant="outline" className="w-1/3" onClick={() => setStepScan(1)}>Sebelumnya</Button>
                                    <Button
                                        className="w-2/3 bg-blue-600 hover:bg-blue-700 text-white"
                                        disabled={selectedGedung.length === 0 || (tamuTerpilih?.gedungTujuan !== "VIP" && !selectedKaryawan)}
                                        onClick={() => { setFaceVerifStatus("waiting"); setStepScan(3); }}
                                    >
                                        Lanjut ke Verifikasi Wajah
                                    </Button>
                                </div>
                            </div>
                        )}

                        {stepScan === 2 && roleSatpam === "area" && (
                            <div className="space-y-5">
                                <div className="bg-green-50 p-4 rounded-xl border border-green-100 space-y-1">
                                    <InfoRow label="ID Tamu" nilai={formatIdTamu(tamuTerpilih?.id, tamuTerpilih?.gedungTujuan === "VIP" || tamuTerpilih?.isVip)} />
                                    <InfoRow label="Nama Lengkap" nilai={tamuTerpilih?.namaTamu || "-"} />
                                    <InfoRow label="Instansi/Asal" nilai={tamuTerpilih?.asalInstansi || "-"} />
                                    <InfoRow label="Email" nilai={tamuTerpilih?.email || "-"} />
                                    <InfoRow label="NIK" nilai={tamuTerpilih?.nik || tamuTerpilih?.noKtp || "-"} />
                                    <InfoRow label="No. Handphone" nilai={tamuTerpilih?.noTelp || "-"} />
                                    <InfoRow label="Tujuan" nilai={tamuTerpilih?.tujuanKunjungan || "-"} />
                                    <InfoRow label="Karyawan Dituju" nilai={tamuTerpilih?.karyawanDituju || "-"} />
                                    <InfoRow label="Dept. Tujuan" nilai={tamuTerpilih?.departemen || "-"} />
                                    <div className="border-t border-green-200 my-2 pt-2"></div>
                                    <InfoRow
                                        label="Waktu Kunjungan"
                                        nilai={`${formatTanggalJam(tamuTerpilih?.waktuCheckIn)} s/d ${formatTanggalJam(tamuTerpilih?.waktuCheckOut)}`}
                                    />
                                    {(tamuTerpilih?.ktpUrl || tamuTerpilih?.fotoKtp || tamuTerpilih?.selfieUrl || tamuTerpilih?.fotoSelfie || tamuTerpilih?.suratTugasPath) && (
                                        <div className="pt-3 border-t border-green-200 mt-2">
                                            <p className="font-bold text-green-700 mb-2 text-[11px] uppercase tracking-wider">Dokumen Identitas</p>
                                            {tamuTerpilih?.suratTugasPath && (
                                                <a href={`/api/berkas/${tamuTerpilih.suratTugasPath}`} target="_blank" rel="noopener noreferrer" className="mb-2 inline-flex items-center gap-1.5 rounded-lg border border-green-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-green-700 hover:bg-green-50">
                                                    <FileText className="h-3.5 w-3.5" /> Lihat Surat Tugas
                                                </a>
                                            )}
                                            <div className="grid grid-cols-2 gap-3">
                                                <div className="text-center">
                                                    <p className="text-[10px] text-slate-500 mb-1.5 font-medium">Foto KTP</p>
                                                    {(tamuTerpilih?.ktpUrl || tamuTerpilih?.fotoKtp) ? (
                                                        <img src={tamuTerpilih.ktpUrl || tamuTerpilih.fotoKtp} alt="KTP" className="w-full h-20 object-cover rounded-lg border border-green-200 bg-white" />
                                                    ) : (
                                                        <div className="w-full h-20 rounded-lg bg-slate-100 border border-dashed border-slate-300 flex items-center justify-center">
                                                            <IdCard className="h-6 w-6 text-slate-300" />
                                                        </div>
                                                    )}
                                                </div>
                                                <div className="text-center">
                                                    <p className="text-[10px] text-slate-500 mb-1.5 font-medium">Foto Selfie</p>
                                                    {(tamuTerpilih?.selfieUrl || tamuTerpilih?.fotoSelfie) ? (
                                                        <img src={tamuTerpilih.selfieUrl || tamuTerpilih.fotoSelfie} alt="Selfie" className="w-16 h-20 object-cover rounded-lg border-2 border-green-300 mx-auto" />
                                                    ) : (
                                                        <div className="w-16 h-20 rounded-lg bg-slate-100 border border-dashed border-slate-300 flex items-center justify-center mx-auto">
                                                            <Camera className="h-6 w-6 text-slate-300" />
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                    {tamuTerpilih?.anggotaRombongan && tamuTerpilih.anggotaRombongan.length > 0 && (
                                        <div className="pt-3 border-t border-green-200 mt-2">
                                            <p className="font-bold text-green-700 mb-1.5 text-[11px] uppercase tracking-wider">
                                                Anggota Rombongan ({tamuTerpilih.anggotaRombongan.length} Orang):
                                            </p>
                                            <div className="max-h-28 overflow-y-auto space-y-1 bg-white p-2 rounded border border-green-100 text-[11px]">
                                                {tamuTerpilih.anggotaRombongan.map((ang: any, i: number) => (
                                                    <div key={i} className="text-slate-700 flex justify-between py-0.5 border-b border-slate-50 last:border-0">
                                                        <span className="font-medium">{i + 1}. {ang.nama}</span>
                                                        <span className="text-slate-400 font-mono text-[10px]">{ang.noTelp || ang.email || "-"}</span>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </div>
                                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                                    <p className="text-sm text-slate-700">
                                        Pastikan tamu memiliki keperluan untuk memasuki area dalam gedung ini sesuai dengan data di atas.
                                    </p>
                                </div>
                                <div className="flex gap-2 pt-2">
                                    <Button variant="outline" className="w-1/3" onClick={() => setStepScan(1)}>
                                        Sebelumnya
                                    </Button>
                                    <Button
                                        className="w-2/3 bg-green-600 hover:bg-green-700 text-white"
                                        onClick={() => { setFaceVerifStatus("waiting"); setStepScan(3); }}
                                    >
                                        Lanjut ke Verifikasi Wajah
                                    </Button>
                                </div>
                            </div>
                        )}

                        {stepScan === 3 && (
                            <div className="space-y-5">
                                <div className="space-y-1.5">
                                    <Label className="flex items-center font-semibold">
                                        <Scan className="mr-2 h-4 w-4" /> Verifikasi Wajah Biometrik
                                    </Label>
                                    <p className="text-xs text-slate-500">
                                        Ambil foto wajah tamu lalu verifikasi ke sistem. Bila gagal, tersedia opsi verifikasi manual.
                                    </p>
                                </div>

                                <VerifikasiGate
                                    tiketToken={tiketTokenScan}
                                    namaTamu={tamuTerpilih?.namaTamu}
                                    gateDefault={roleSatpam === "gateUtama" ? "GATE_UTAMA" : "GATE_LOBBY"}
                                    gateOptions={
                                        roleSatpam === "gateUtama"
                                            ? (["GATE_UTAMA"] as GateLokasi[])
                                            : (["GATE_AREA", "GATE_LOBBY", "CHECK_IN"] as GateLokasi[])
                                    }
                                    onSelesai={async () => {
                                        await fetchTamu();
                                        tutupModal();
                                    }}
                                />

                                <div className="flex gap-2">
                                    <Button variant="outline" className="w-full" onClick={() => setStepScan(2)}>Sebelumnya</Button>
                                </div>
                            </div>
                        )}
                    </div>
                </DialogContent>
            </Dialog>

            <Dialog open={modalAction === "scan_checkout"} onOpenChange={(open) => !open && tutupModal()}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Scan Check-out — {roleSatpam === "gateUtama" ? "Gate Utama" : "Area"}</DialogTitle>
                    </DialogHeader>
                    <div className="aspect-square bg-black rounded-xl overflow-hidden">
                        <Scanner onScan={(result) => {
                            if (!result) return;
                            let rawQr = "";
                            if (typeof result === "string") {
                                rawQr = result;
                            } else if (Array.isArray(result) && result.length > 0) {
                                const resObj = result[0] as any;
                                rawQr = resObj?.rawValue || resObj?.text || String(result[0]);
                            } else if (result && typeof result === "object") {
                                rawQr = (result as any).rawValue || (result as any).text || "";
                            }
                            rawQr = rawQr.trim();
                            if (!rawQr) return;
                            // QR tiket berisi tiketToken acak; cocokkan via tiketToken (fallback nfc/id).
                            const found = dataTamu.find((t: any) => {
                                if (!t) return false;
                                const dbToken = String(t.tiketToken || "").trim();
                                const dbNfcId = String(t.nfcId || "").trim();
                                return (dbToken && dbToken === rawQr) || dbNfcId === rawQr || String(t.id) === rawQr;
                            });
                            setTamuTerpilih(found ?? null);
                            setTiketTokenScan(found?.tiketToken || rawQr);
                            setStepScan(3);
                            setModalAction("checkout");
                        }}
                        />
                    </div>
                    <Button variant="outline" size="sm" className="text-[10px] w-full mt-2" onClick={() => {
                            if (dataTamu.length) {
                                setTamuTerpilih(dataTamu[0]);
                                setTiketTokenScan(dataTamu[0].tiketToken || null);
                            }
                            setStepScan(3);
                            setModalAction("checkout");
                        }}
                    >
                        (Dev) Lewati Kamera
                    </Button>
                </DialogContent>
            </Dialog>

            <Dialog open={modalAction === "checkout_confirm"} onOpenChange={(open) => !open && setModalAction(null)}>
                <DialogContent className={`sm:max-w-md overflow-hidden rounded-xl border p-0 ${
                    tamuTerpilih?.gedungTujuan === "VIP" || tamuTerpilih?.isVip ? "border-amber-400 ring-2 ring-amber-300" : "border-slate-200"
                }`}>
                    <div className={`px-6 py-4 border-b ${
                        tamuTerpilih?.gedungTujuan === "VIP" || tamuTerpilih?.isVip
                            ? "bg-gradient-to-r from-amber-500 to-yellow-600 text-white" 
                            : "bg-gradient-to-r from-red-500 to-rose-600 text-white"
                    }`}>
                        <DialogTitle className="text-lg font-bold flex items-center gap-2">
                            <LogOut className="h-5 w-5" />
                            Konfirmasi Keluar / Check-out {tamuTerpilih?.gedungTujuan === "VIP" ? "VIP" : "Tamu"}
                        </DialogTitle>
                        <p className="text-xs mt-0.5 opacity-90">
                            ID Card: {tamuTerpilih?.id || "-"} | Status Saat Ini: {tamuTerpilih?.statusKunjungan}
                        </p>
                    </div>
                    <div className="p-6 space-y-4 bg-white max-h-[65vh] overflow-y-auto">
                        <div className="space-y-2 text-sm">
                            <div className="flex justify-between border-b pb-1.5"><span className="text-slate-400">Nama Tamu</span><span className="font-bold text-slate-800">{tamuTerpilih?.namaTamu || "-"}</span></div>
                            <div className="flex justify-between border-b pb-1.5"><span className="text-slate-400">Instansi</span><span className="font-medium text-slate-700">{tamuTerpilih?.asalInstansi || "-"}</span></div>
                            <div className="flex justify-between border-b pb-1.5"><span className="text-slate-400">Gedung Tujuan</span><span className="font-semibold text-slate-700">{tamuTerpilih?.gedungTujuan || "-"}</span></div>
                            <div className="flex justify-between border-b pb-1.5"><span className="text-slate-400">NFC Card UID</span><span className="font-mono text-slate-600">{tamuTerpilih?.nfcId || tamuTerpilih?.uidNfc || "Belum Terpasang"}</span></div>
                        </div>
                        {tamuTerpilih?.gedungTujuan !== "VIP" && tamuTerpilih?.anggotaRombongan && tamuTerpilih.anggotaRombongan.length > 0 && (
                            <div className="p-3 bg-blue-50/50 border border-blue-100 rounded-xl space-y-1.5 text-left">
                                <p className="text-xs font-bold uppercase tracking-wider text-blue-700 flex items-center gap-1">
                                    <UsersRound className="h-3.5 w-3.5" /> Anggota Rombongan ({tamuTerpilih.anggotaRombongan.length} Orang)
                                </p>
                                <div className="max-h-24 overflow-y-auto space-y-1 pr-1 text-xs">
                                    {tamuTerpilih.anggotaRombongan.map((anggota: any, idx: number) => (
                                        <div key={idx} className="bg-white border border-slate-200 rounded-md p-1.5 font-medium text-slate-700">
                                            {idx + 1}. {anggota.nama} {anggota.noTelp ? `(${anggota.noTelp})` : ''}
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                        {(tamuTerpilih?.gedungTujuan === "VIP" || tamuTerpilih?.isVip || tamuTerpilih?.tipeTamu === "vip") && (tamuTerpilih?.jumlahTamu > 0 || tamuTerpilih?.jumlahRombongan > 0 || tamuTerpilih?.jumlahAnggotaVip > 0) && (
                            <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-left text-xs font-bold text-amber-800">
                                membawa Pengikut VIP: +{tamuTerpilih?.jumlahTamu || tamuTerpilih?.jumlahRombongan || tamuTerpilih?.jumlahAnggotaVip} Orang
                            </div>
                        )}
                        <div className="pt-2 border-t border-slate-200 text-left">
                            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2.5 flex items-center gap-1.5">
                                Tracking Riwayat Tap Aktual Kartu
                            </h4>
                            <div className="relative pl-4 border-l-2 border-slate-200 space-y-3 text-xs ml-1.5">
                                {(() => {
                                    let listLog = [];
                                    if (Array.isArray(tamuTerpilih?.riwayatTap)) listLog = tamuTerpilih.riwayatTap;
                                    else if (typeof tamuTerpilih?.riwayatTap === "string") {
                                        try { const parsed = JSON.parse(tamuTerpilih.riwayatTap); if (Array.isArray(parsed)) listLog = parsed; } catch(e){}
                                    }
                                    if (listLog.length > 0) {
                                        return listLog.map((log: any, idx: number) => (
                                            <div key={idx} className="relative">
                                                <div className={`absolute -left-[21px] mt-0.5 w-2.5 h-2.5 rounded-full ring-4 ring-white ${
                                                    log.jenisTap === "OUT" || log.status?.toLowerCase().includes("out") ? "bg-rose-500" : "bg-emerald-500"
                                                }`} />
                                                <p className="font-semibold text-slate-800">{log.lokasiGate || log.namaGate || "Gate Area"}</p>
                                                <p className="text-slate-500 text-[11px]">{log.waktuTap ? new Date(log.waktuTap).toLocaleString('id-ID') : "-"} ({log.jenisTap || "Tap"})</p>
                                            </div>
                                        ));
                                    }
                                    return <p className="text-slate-400 italic text-[11px]">Belum ada pergerakan kartu NFC terekam.</p>
                                })()}
                            </div>
                        </div>
                    </div>
                    <div className="px-6 py-3 bg-slate-50 border-t flex justify-end gap-2">
                        <Button variant="outline" size="sm" onClick={() => setModalAction(null)}>Batal</Button>
                        <Button 
                            size="sm" 
                            className={tamuTerpilih?.gedungTujuan === "VIP" ? "bg-amber-600 hover:bg-amber-700 text-white" : "bg-red-600 hover:bg-red-700 text-white"} 
                            onClick={async () => {
                                try {
                                    setDataTamu((prev: any[]) => prev.map((t) => {
                                        if (t.id === tamuTerpilih.id) {
                                            return {
                                                ...t,
                                                statusKunjungan: "Check-out",
                                                waktuCheckOut: new Date().toISOString() 
                                            };
                                        }
                                        return t;
                                    }));
                                    alert(`Berhasil Memproses Check-out untuk ${tamuTerpilih.namaTamu}`);
                                    setModalAction(null);
                                    setTamuTerpilih(null);
                                } catch (err) {
                                    alert("Gagal memproses check-out");
                                }
                            }}
                        >
                            Fix Check-out
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>

            <Dialog open={modalAction === "checkout"} onOpenChange={(open) => !open && tutupModal()}>
                <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>
                            {stepScan === 1 ? "Scan Tiket Keluar" : `Proses Check-out: ${tamuTerpilih?.namaTamu}`}
                        </DialogTitle>
                    </DialogHeader>
                    {roleSatpam === "gateUtama" && (
                        <div className="space-y-4">
                            {stepScan === 1 && (
                                <div className="space-y-3 text-center">
                                    <Label className="font-bold text-slate-700 block text-sm">Scan QR Code Tiket Tamu Reguler</Label>
                                    <div className="aspect-square max-w-[280px] mx-auto bg-black rounded-xl overflow-hidden border shadow-inner">
                                        <Scanner onScan={(result) => {
                                            if (!result) return;
                                            let rawQr = "";
                                            if (typeof result === "string") { rawQr = result; }
                                            else if (Array.isArray(result) && result.length > 0) {
                                                const resObj = result[0] as any;
                                                rawQr = resObj?.rawValue || resObj?.text || String(result[0]);
                                            }
                                            rawQr = rawQr.trim();
                                            if (!rawQr) return;
                                            const scanMurni = rawQr.replace("PKC-", "").replace("VIP-", "").replace(/^0+/, "").trim();
                                            const ditemukan = dataTamu.find(t => {
                                                if (!t) return false;
                                                const dbIdMurni = String(t.id || "").trim().replace(/^0+/, "");
                                                const dbToken = String(t.tiketToken || "").trim();
                                                return (dbToken && dbToken === rawQr) || dbIdMurni === scanMurni || String(t.id) === rawQr || String(t.nfcId) === rawQr;
                                            });
                                            if (ditemukan) {
                                                setTamuTerpilih(ditemukan);
                                                setTiketTokenScan(ditemukan.tiketToken || rawQr);
                                                setStepScan(2);
                                            } else {
                                                setTamuTerpilih(null);
                                                setTiketTokenScan(rawQr);
                                                setStepScan(2);
                                            }
                                        }} />
                                    </div>
                                </div>
                            )}
                            {stepScan === 2 && tamuTerpilih && (
                                <div className="space-y-4">
                                    <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3 text-xs">
                                        <p className="font-bold text-slate-700 uppercase tracking-wider border-b pb-1">Detail Informasi Tamu</p>
                                        <div className="grid grid-cols-2 gap-y-2 gap-x-4">
                                            <div><span className="text-slate-400">Nama Tamu:</span> <p className="font-bold text-slate-800">{tamuTerpilih.namaTamu}</p></div>
                                            <div><span className="text-slate-400">Instansi:</span> <p className="font-medium text-slate-700">{tamuTerpilih.asalInstansi || "-"}</p></div>
                                            <div><span className="text-slate-400">Karyawan Dituju:</span> <p className="font-medium text-slate-700">{tamuTerpilih.karyawanDituju || "-"}</p></div>
                                            <div><span className="text-slate-400">Gedung Tujuan:</span> <p className="font-bold text-blue-600">{tamuTerpilih.gedungTujuan || "-"}</p></div>
                                        </div>
                                        {tamuTerpilih?.anggotaRombongan && tamuTerpilih?.anggotaRombongan?.length > 0 && (
                                            <div className="pt-2 border-t border-slate-200">
                                                <p className="font-bold text-blue-600 mb-1">Anggota Rombongan ({tamuTerpilih.anggotaRombongan.length} Orang):</p>
                                                <div className="max-h-24 overflow-y-auto space-y-1 bg-white p-2 rounded border text-[11px]">
                                                    {tamuTerpilih.anggotaRombongan.map((ang: any, i: number) => (
                                                        <div key={i} className="text-slate-700">
                                                            {i + 1}. {ang.nama} | <span className="text-slate-500">{ang.noTelp || "-"}</span>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                        <div className="pt-2 border-t border-slate-200">
                                            <p className="font-bold text-slate-600 mb-1">Riwayat Tap Aktual Kartu:</p>
                                            <div className="pl-3 border-l-2 border-slate-300 space-y-1.5 text-[11px]">
                                                {(() => {
                                                    let listLog = [];
                                                    if (Array.isArray(tamuTerpilih?.riwayatTap)) listLog = tamuTerpilih.riwayatTap;
                                                    else if (typeof tamuTerpilih?.riwayatTap === "string") {
                                                        try { listLog = JSON.parse(tamuTerpilih.riwayatTap); } catch(e){}
                                                    }
                                                    if (listLog && listLog.length > 0) {
                                                        return listLog.map((log: any, idx: number) => (
                                                            <div key={idx} className="text-slate-700">
                                                                <span className="font-bold text-slate-800">{log.lokasiGate || "Gate Area"}</span> 
                                                                <span className="text-slate-400 mx-1">•</span>
                                                                <span className="text-slate-500">{log.waktuTap ? new Date(log.waktuTap).toLocaleTimeString('id-ID') : "-"}</span>
                                                                <span className="text-amber-600 font-mono ml-1.5 bg-amber-50 px-1 rounded border border-amber-200">({log.jenisTap || "TAP"})</span>
                                                            </div>
                                                        ));
                                                    }
                                                    return <p className="text-slate-400 italic">Belum ada riwayat tap kartu.</p>;
                                                })()}
                                            </div>
                                        </div>
                                    </div>
                                    <div className="flex gap-2 pt-2">
                                        <Button variant="outline" className="flex-1" onClick={tutupModal}>Batal</Button>
                                        <Button className="flex-1 bg-blue-600 hover:bg-blue-700 text-white" onClick={() => setStepScan(3)}>
                                            Lanjut ke Verifikasi
                                        </Button>
                                    </div>
                                </div>
                            )}
                            {stepScan === 3 && (
                                <div className="space-y-4">
                                    <VerifikasiGate
                                        tiketToken={tiketTokenScan ?? tamuTerpilih?.tiketToken ?? null}
                                        namaTamu={tamuTerpilih?.namaTamu}
                                        gateDefault={"CHECK_OUT"}
                                        gateOptions={["CHECK_OUT"] as GateLokasi[]}
                                        onSelesai={async () => { await fetchTamu(); tutupModal(); }}
                                    />
                                    <Button variant="outline" className="w-full" onClick={() => setStepScan(2)}>Kembali</Button>
                                </div>
                            )}
                        </div>
                    )}
                    {roleSatpam === "area" && (
                        <div className="space-y-4">
                            {stepScan < 3 ? (
                                <>
                                    <p className="text-sm text-slate-600">
                                        Scan QR tiket tamu, lalu verifikasi wajah untuk check-out dari area.
                                    </p>
                                    <Button className="w-full bg-blue-600 hover:bg-blue-700 text-white" onClick={() => setStepScan(3)}>
                                        Lanjut ke Verifikasi Wajah
                                    </Button>
                                </>
                            ) : (
                                <VerifikasiGate
                                    tiketToken={tiketTokenScan ?? tamuTerpilih?.tiketToken ?? null}
                                    namaTamu={tamuTerpilih?.namaTamu}
                                    gateDefault={"CHECK_OUT"}
                                    gateOptions={["CHECK_OUT"] as GateLokasi[]}
                                    onSelesai={async () => { await fetchTamu(); tutupModal(); }}
                                />
                            )}
                        </div>
                    )}
                </DialogContent>
            </Dialog>

            <Dialog open={modalAction === "detail"} onOpenChange={(open) => !open && setModalAction(null)}>
                <DialogContent className="max-w-md w-[95vw] md:w-full max-h-[85vh] p-0 overflow-hidden flex flex-col rounded-xl">
                    <DialogHeader className="px-6 py-3 border-b border-slate-100 shrink-0">
                        <DialogTitle className="flex items-center gap-2 text-base font-bold text-slate-800">
                            {tamuTerpilih?.tipeTamu === "vip" || tamuTerpilih?.isVip ? (
                                <>
                                    <FaCrown className="text-amber-500 h-5 w-5 shrink-0" />
                                    <span>Detail Kunjungan Tamu VIP</span>
                                </>
                            ) : (
                                <>
                                    <div className="h-4 w-1 bg-blue-600 rounded-full shrink-0" />
                                    <span>Detail Kunjungan Tamu Reguler</span>
                                </>
                            )}
                        </DialogTitle>
                    </DialogHeader>
                    <div className="flex-1 overflow-y-auto px-6 pt-2 pb-6 space-y-3 min-h-0 text-slate-800">
                    {tamuTerpilih && (
                        <div className="space-y-3">
                            {(tamuTerpilih?.tipeTamu === "vip" || tamuTerpilih?.isVip) ? (
                                <div className="space-y-1 bg-amber-50/50 p-3 rounded-xl border border-amber-100 -mt-1">
                                    <InfoRow label="ID Tamu VIP" nilai={formatIdTamu(tamuTerpilih.id, true)} />
                                    <InfoRow label="Instansi / Perusahaan" nilai={tamuTerpilih.asalInstansi || tamuTerpilih.instansi || "Tamu VIP"} />
                                    <InfoRow label="No. Telp Perwakilan" nilai={tamuTerpilih.noTelp || tamuTerpilih.phone || "-"} />
                                    <InfoRow label="Departemen Dituju" nilai={tamuTerpilih.departemen || "-"} />
                                    <InfoRow label="Waktu Kunjungan" nilai={tamuTerpilih.waktuKunjungan ? formatTanggalJam(tamuTerpilih.waktuKunjungan) : "-"} />
                                    <InfoRow label="Keperluan / Tujuan" nilai={tamuTerpilih.tujuanKunjungan || "-"} />
                                    <InfoRow label="Jumlah Tamu" nilai={`${(tamuTerpilih.jumlahTamu ?? 0) + 1} orang`} />
                                    <InfoRow label="No. Kartu NFC" nilai={tamuTerpilih.nfcId || "-"} />
                                    <InfoRow label="Akses Gedung" nilai={tamuTerpilih.aksesAktif || "-"} />
                                    <div className="border-t border-amber-200/60 my-2 pt-2"></div>
                                    <InfoRow label="Tipe Akses" nilai="VIP PASS (Tanpa Batas Waktu)" />
                                </div>
                            ) : (
                                <div className="space-y-1 bg-blue-50/50 p-3 rounded-xl border border-blue-100">
                                    <InfoRow label="ID Tamu" nilai={formatIdTamu(tamuTerpilih.id)} />
                                    <InfoRow label="Nama Lengkap" nilai={tamuTerpilih.namaTamu || tamuTerpilih.name || "-"} />
                                    <InfoRow label="Instansi / Asal" nilai={tamuTerpilih.asalInstansi || tamuTerpilih.instansi || "-"} />
                                    <InfoRow label="Email" nilai={tamuTerpilih.email || "-"} />
                                    <InfoRow label="NIK / KTP" nilai={tamuTerpilih.nik || "-"} />
                                    <InfoRow label="No. Handphone" nilai={tamuTerpilih.noTelp || tamuTerpilih.phone || "-"} />
                                    <InfoRow label="Tujuan Kunjungan" nilai={tamuTerpilih.tujuanKunjungan || "-"} />
                                    <InfoRow label="Karyawan Dituju" nilai={tamuTerpilih.karyawanDituju || tamuTerpilih.karyawan || "-"} />
                                    <InfoRow label="Departemen" nilai={tamuTerpilih.departemen || "-"} />
                                    <div className="border-t border-blue-100 my-2 pt-2"></div>
                                    <InfoRow
                                        label="Rencana Kunjungan"
                                        nilai={tamuTerpilih.waktuCheckIn && tamuTerpilih.waktuCheckOut ? (
                                            `${formatTanggalJam(tamuTerpilih.waktuCheckIn)} s/d ${formatTanggalJam(tamuTerpilih.waktuCheckOut)}`
                                        ) : "-"}
                                    />
                                    {(tamuTerpilih?.ktpUrl || tamuTerpilih?.fotoKtp || tamuTerpilih?.selfieUrl || tamuTerpilih?.fotoSelfie || tamuTerpilih?.suratTugasPath) && (
                                        <div className="pt-3 border-t border-blue-100 mt-2">
                                            <p className="font-bold text-blue-700 mb-2 text-[11px] uppercase tracking-wider">Dokumen Identitas</p>
                                            {tamuTerpilih?.suratTugasPath && (
                                                <a href={`/api/berkas/${tamuTerpilih.suratTugasPath}`} target="_blank" rel="noopener noreferrer" className="mb-2 inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-blue-700 hover:bg-blue-50">
                                                    <FileText className="h-3.5 w-3.5" /> Lihat Surat Tugas
                                                </a>
                                            )}
                                            <div className="grid grid-cols-2 gap-3">
                                                <div className="text-center">
                                                    <p className="text-[10px] text-slate-500 mb-1.5 font-medium">Foto KTP</p>
                                                    {(tamuTerpilih?.ktpUrl || tamuTerpilih?.fotoKtp) ? (
                                                        <img src={tamuTerpilih.ktpUrl || tamuTerpilih.fotoKtp} alt="KTP" className="w-full h-20 object-cover rounded-lg border border-blue-200 bg-white" />
                                                    ) : (
                                                        <div className="w-full h-20 rounded-lg bg-slate-100 border border-dashed border-slate-300 flex items-center justify-center">
                                                            <IdCard className="h-6 w-6 text-slate-300" />
                                                        </div>
                                                    )}
                                                </div>
                                                <div className="text-center">
                                                    <p className="text-[10px] text-slate-500 mb-1.5 font-medium">Foto Selfie</p>
                                                    {(tamuTerpilih?.selfieUrl || tamuTerpilih?.fotoSelfie) ? (
                                                        <img src={tamuTerpilih.selfieUrl || tamuTerpilih.fotoSelfie} alt="Selfie" className="w-16 h-20 object-cover rounded-lg border-2 border-blue-300 mx-auto" />
                                                    ) : (
                                                        <div className="w-16 h-20 rounded-lg bg-slate-100 border border-dashed border-slate-300 flex items-center justify-center mx-auto">
                                                            <Camera className="h-6 w-6 text-slate-300" />
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}
                            {tamuTerpilih.anggotaRombongan && tamuTerpilih.anggotaRombongan.length > 0 && (
                                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                                    <p className="font-bold text-slate-700 mb-1.5 text-xs uppercase tracking-wider">
                                        Anggota Rombongan ({tamuTerpilih.anggotaRombongan.length} Orang):
                                    </p>
                                    <div className="max-h-24 overflow-y-auto space-y-1 bg-white p-2 rounded border border-slate-200 text-[11px]">
                                        {tamuTerpilih.anggotaRombongan.map((ang: any, i: number) => (
                                            <div key={i} className="text-slate-700 flex justify-between py-0.5 border-b border-slate-50 last:border-0">
                                                <span className="font-medium">{i + 1}. {ang.nama}</span>
                                                <span className="text-slate-400">{ang.noTelp || "-"}</span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                                <p className="font-bold text-slate-700 border-b border-slate-200 pb-1.5 uppercase tracking-wider text-[11px]">
                                    Riwayat Tap Aktual (Sistem)
                                </p>
                                <div className="space-y-1.5 max-h-32 overflow-y-auto pt-0.5 text-xs">
                                    {(tamuTerpilih.checkin || tamuTerpilih.aktualCheckIn) && (
                                        <p className="text-slate-700 flex justify-between py-0.5 border-b border-slate-100 last:border-0">
                                            <span className="font-medium">• Gate Masuk (Utama)</span>
                                            <span className="text-slate-500 font-mono text-[11px]">{formatTanggalJam(tamuTerpilih.checkin || tamuTerpilih.aktualCheckIn)}</span>
                                        </p>
                                    )}
                                    {Array.isArray(tamuTerpilih.riwayatTap) && tamuTerpilih.riwayatTap.length > 0 ? (
                                        tamuTerpilih.riwayatTap.map((log: any, index: number) => (
                                            <p key={index} className="text-slate-700 flex justify-between py-0.5 border-b border-slate-100 last:border-0">
                                                <span className="font-medium">• {log.lokasiGate || log.lokasiTap || "Gate"}</span>
                                                <span className="text-slate-500 font-mono text-[11px]">{formatTanggalJam(log.waktuTap)}</span>
                                            </p>
                                        ))
                                    ) : (
                                        typeof tamuTerpilih.riwayatTap === "string" && tamuTerpilih.riwayatTap ? (
                                            <p className="text-slate-600 py-0.5">• {tamuTerpilih.riwayatTap}</p>
                                        ) : null
                                    )}
                                    {(tamuTerpilih.checkout || tamuTerpilih.aktualCheckOut) && (
                                        <p className="text-slate-700 flex justify-between py-0.5 border-b border-slate-100 last:border-0">
                                            <span className="font-medium">• Selesai Kunjungan (Sistem)</span>
                                            <span className="text-slate-500 font-mono text-[11px]">{formatTanggalJam(tamuTerpilih.checkout || tamuTerpilih.aktualCheckOut)}</span>
                                        </p>
                                    )}
                                    {!(tamuTerpilih.checkin || tamuTerpilih.aktualCheckIn) && !tamuTerpilih.riwayatTap && (
                                        <p className="text-slate-400 italic py-1 text-center">Belum ada aktivitas tap kartu.</p>
                                    )}
                                </div>
                            </div>
                        </div>
                    )}
                </div>
                </DialogContent>
            </Dialog>

            <Dialog open={isModalVipOpen} onOpenChange={setIsModalVipOpen}>
                <DialogContent className="max-w-md w-[95vw] md:w-full max-h-[85vh] p-0 overflow-hidden flex flex-col rounded-xl border border-amber-200 bg-white">
                    <DialogHeader className="p-6 pb-4 border-b border-slate-100 shrink-0">
                        <DialogTitle className="text-lg font-bold text-amber-800 flex items-center gap-2">
                            <FaCrown className="h-5 w-5 shrink-0" /> Registrasi Kunjungan Tamu VIP
                        </DialogTitle>
                    </DialogHeader>
                    <div className="flex-1 overflow-y-auto p-6 space-y-4 min-h-0">
                        {stepVip === 1 && (
                            <div className="space-y-4">
                                <div className="space-y-1">
                                    <label className="text-xs font-semibold text-slate-600">Instansi / Perusahaan</label>
                                    <input 
                                        type="text" 
                                        className="w-full px-3 py-2 border rounded-lg text-sm bg-white text-slate-900" 
                                        placeholder="Masukkan nama instansi asal..."
                                        value={instansiVip}
                                        onChange={(e) => setInstansiVip(e.target.value)}
                                    />
                                </div>
                                <div className="space-y-1">
                                    <label className="text-xs font-semibold text-slate-600">No. Handphone / WA</label>
                                    <input 
                                        type="text" 
                                        className="w-full px-3 py-2 border rounded-lg text-sm bg-white text-slate-900" 
                                        placeholder="Contoh: 081234567xxx"
                                        value={noTelpVip}
                                        onChange={(e) => setNoTelpVip(e.target.value)}
                                    />
                                </div>
                                <div className="space-y-1">
                                    <label className="text-xs font-semibold text-slate-600">Departemen Dituju</label>
                                    <select
                                        className="w-full px-3 py-2 border rounded-lg text-sm bg-white text-slate-900"
                                        value={departemenVip}
                                        onChange={(e) => setDepartemenVip(e.target.value)}
                                    >
                                        <option value="">— Pilih departemen —</option>
                                        {daftarDepartemenVip.map((d) => (
                                            <option key={d.nama} value={d.nama}>{d.nama}</option>
                                        ))}
                                    </select>
                                </div>
                                <div className="space-y-1">
                                    <label className="text-xs font-semibold text-slate-600">Waktu Kunjungan</label>
                                    <input
                                        type="datetime-local"
                                        className="w-full px-3 py-2 border rounded-lg text-sm bg-white text-slate-900"
                                        value={waktuKunjunganVip}
                                        onChange={(e) => setWaktuKunjunganVip(e.target.value)}
                                    />
                                </div>
                                <div className="space-y-1">
                                    <label className="text-xs font-semibold text-slate-600">Tujuan Kunjungan</label>
                                    <textarea
                                        className="w-full px-3 py-2 border rounded-lg text-sm bg-white text-slate-900"
                                        placeholder="Masukkan detail tujuan kunjungan..."
                                        rows={3}
                                        value={tujuanVip}
                                        onChange={(e) => setTujuanVip(e.target.value)}
                                    />
                                </div>
                                <div className="space-y-1">
                                    <label className="text-xs font-bold text-amber-700 uppercase tracking-wider flex items-center gap-1">
                                        Jumlah Anggota Yang Ikut (Rombongan)
                                    </label>
                                    <div className="flex items-center gap-2">
                                        <input 
                                            type="number" 
                                            min="0"
                                            className="w-32 px-3 py-2 border rounded-lg text-sm bg-white text-slate-900 font-bold text-center" 
                                            placeholder="0"
                                            value={jumlahAnggotaVip}
                                            onChange={(e) => setJumlahAnggotaVip(Math.max(0, parseInt(e.target.value) || 0))}
                                        />
                                        <span className="text-xs text-slate-500 font-medium">
                                            *Isi <span className="font-bold text-slate-700">0</span> jika datang sendirian.
                                        </span>
                                    </div>
                                </div>
                            </div>
                        )}
                        {stepVip === 2 && (
                            <div className="space-y-4">
                                <div className={`p-4 rounded-xl border text-center space-y-3 ${uidNfc ? "bg-emerald-50 border-emerald-200" : "bg-amber-50 border-amber-200 border-dashed"}`}>
                                    <div>
                                        <p className="text-sm font-bold text-slate-700">
                                            {uidNfc ? "Kartu NFC Berhasil Terdeteksi" : "Silakan Tap Kartu NFC VIP ke Reader..."}
                                        </p>
                                    </div>
                                    <div className="max-w-xs mx-auto pt-1">
                                        <label className="block text-[11px] font-semibold text-slate-500 text-left mb-1 uppercase tracking-wider">
                                            Input UID Manual:
                                        </label>
                                        <input 
                                            type="text"
                                            className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm font-mono text-center bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:border-amber-500 uppercase"
                                            placeholder="Ketik UID kartu di sini..."
                                            value={uidNfc}
                                            onChange={(e) => setUidNfc(e.target.value)}
                                        />
                                    </div>
                                </div>
                                <div className="space-y-2">
                                    <label className="text-xs font-bold uppercase text-slate-500 tracking-wider">Beri Hak Akses Area/Gedung:</label>
                                    <div className="grid grid-cols-2 gap-2 text-sm text-slate-700 pt-1">
                                        <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={aksesBeri.gateUtama} onChange={(e) => setAksesBeri({...aksesBeri, gateUtama: e.target.checked})} /> Gate Utama</label>
                                        <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={aksesBeri.gateParkir} onChange={(e) => setAksesBeri({...aksesBeri, gateParkir: e.target.checked})} /> Gate Parkir</label>
                                        <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={aksesBeri.gpa} onChange={(e) => setAksesBeri({...aksesBeri, gpa: e.target.checked})} /> GPA</label>
                                        <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={aksesBeri.diklat} onChange={(e) => setAksesBeri({...aksesBeri, diklat: e.target.checked})} /> Gedung Diklat</label>
                                        <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={aksesBeri.pabrik1a} onChange={(e) => setAksesBeri({...aksesBeri, pabrik1a: e.target.checked})} /> Pabrik 1A</label>
                                        <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={aksesBeri.pabrik1b} onChange={(e) => setAksesBeri({...aksesBeri, pabrik1b: e.target.checked})} /> Pabrik 1B</label>
                                        <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={aksesBeri.mo} onChange={(e) => setAksesBeri({...aksesBeri, mo: e.target.checked})} /> Gedung MO</label>
                                        <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={aksesBeri.lc} onChange={(e) => setAksesBeri({...aksesBeri, lc: e.target.checked})} /> Gedung LC</label>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                    <DialogFooter className="p-6 pt-4 border-t border-slate-100 shrink-0">
                        {stepVip === 1 ? (
                            <Button 
                                className="bg-amber-600 hover:bg-amber-700 text-white w-full"
                                onClick={() => {
                                    if (!instansiVip || !tujuanVip || !departemenVip) {
                                        alert("Harap lengkapi instansi, departemen dituju, dan tujuan terlebih dahulu!");
                                        return;
                                    }
                                    setStepVip(2);
                                }}
                            >
                                Lanjut ke Akses & NFC →
                            </Button>
                        ) : (
                            <div className="flex gap-2 w-full">
                                <Button variant="outline" className="w-1/3" onClick={() => setStepVip(1)}>
                                    Kembali
                                </Button>
                                <Button
                                    className="w-2/3 bg-amber-600 hover:bg-amber-700 text-white"
                                    onClick={handleDaftarVip}
                                >
                                    Selesai & Simpan
                                </Button>
                            </div>
                        )}
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* ── Dialog Scan Tamu (alur gate terpadu, POST /api/gate/scan) ── */}
            <ScanTamuDialog
                open={scanDialogOpen}
                onOpenChange={setScanDialogOpen}
                modeGate={modeGate}
                gedung={modeGate === "UTAMA" ? null : (gedungGate || null)}
                aksiDipilih={aksiScanDipilih}
                onSukses={() => { void fetchTamu(); }}
            />
        </div>
    );
}

function RombonganExpandRow({ anggota, colSpan }: { anggota: any[]; colSpan: number }) {
    return (
        <TableRow className="bg-slate-50/80 border-b border-dashed border-slate-200">
            <TableCell colSpan={colSpan} className="py-0 px-0">
                <div className="px-6 py-4">
                    <div className="flex items-center gap-2 mb-3">
                        <UsersRound className="h-4 w-4 text-blue-500" />
                        <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                            Daftar Anggota Rombongan ({anggota.length} Orang)
                        </span>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                        {anggota.map((a: any, i: number) => (
                            <div key={i} className="flex items-start gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2.5 shadow-sm">
                                <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue-50 text-[10px] font-bold text-blue-600 border border-blue-100">
                                    {i + 1}
                                </div>
                                <div className="min-w-0 flex-1 space-y-0.5">
                                    <p className="truncate text-sm font-bold text-slate-700">{a.nama || "-"}</p>
                                    {a.nik && <p className="text-xs text-slate-500 font-mono">NIK: {a.nik}</p>}
                                    <p className="truncate text-xs text-slate-500 font-mono">📧 {a.email && a.email !== "-" ? a.email : "Tidak ada email"}</p>
                                    <p className="text-xs text-slate-500">📞 {a.noTelp && a.noTelp !== "-" ? a.noTelp : (a.noHp && a.noHp !== "-" ? a.noHp : "Tidak ada no telp")}</p>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </TableCell>
        </TableRow>
    );
}

function OverviewRow({ 
    item, 
    index, 
    roleSatpam, 
    setTamuTerpilih, 
    setStepScan, 
    setModalAction,
    formatIdTamu
}: { 
    item: any; 
    index: number; 
    roleSatpam: string;
    setTamuTerpilih: (tamu: any) => void;
    setStepScan: (step: number) => void;
    setModalAction: (action: any) => void;
    formatIdTamu: (id: any, vip: boolean) => string;
}) {
    const [expanded, setExpanded] = useState(false);
    // Render pertama (SSR + hidrasi awal) TIDAK boleh bergantung pada waktu
    // sekarang — kalau tidak, string di cell akan beda antara server & client
    // (mis. 14:57 vs 14:58) dan React membuang seluruh subtree sehingga tabel
    // kosong. Nilai relatif dihitung setelah mount saja.
    const [sudahMount, setSudahMount] = useState(false);
    useEffect(() => { setSudahMount(true); }, []);

    const isVip = item.gedungTujuan === "VIP" || item.isVip;
    const hasRombonganReguler = !isVip && item.anggotaRombongan && item.anggotaRombongan.length > 0;
    const jumlahPengikutVip = item.jumlahTamu || item.jumlahRombongan || item.jumlahAnggotaVip || item.jumlahAnggota || 0;
    const st = item.statusKunjungan || "Menunggu";

    const statusAktif = ["Menunggu", "Menunggu Gate Utama", "Check-in", "Check-in Area"].includes(st);
    // VIP tidak punya batas waktu, jadi tidak dihitung. Baru ada setelah mount
    // agar SSR dan hidrasi awal tidak membaca Date.now().
    const terlambat = sudahMount && statusAktif && !isVip
        ? hitungKeterlambatan(item.waktuCheckOut)
        : null;

    return (
        <>
            <TableRow 
                onClick={() => hasRombonganReguler && setExpanded((v) => !v)}
                className={`${
                    isVip 
                        ? "bg-amber-50/50 hover:bg-amber-100/60" 
                        : terlambat
                            ? "bg-red-50/40 hover:bg-red-50/60"
                            : hasRombonganReguler 
                                ? "bg-blue-50/30 hover:bg-blue-50/60" 
                                : "hover:bg-slate-50"
                } ${hasRombonganReguler ? "cursor-pointer border-l-4 border-l-blue-500" : ""} ${terlambat && !isVip ? "border-l-4 border-l-red-400" : ""} transition-colors text-sm`}
            >
                <TableCell className="px-3 py-2.5 text-xs font-medium text-slate-500 text-center w-12">
                    {index + 1}
                </TableCell>
                <TableCell className="font-bold text-slate-700">
                    {formatIdTamu(item.id, isVip)}
                </TableCell>
                <TableCell className="font-semibold text-slate-800">
                    <div className="flex items-center gap-2">
                        {item.namaTamu || "-"}
                        {isVip && (
                            <span className="bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full text-[10px] font-bold border border-amber-300">VIP</span>
                        )}
                        {hasRombonganReguler && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 text-blue-700 px-2 py-0.5 text-[10px] font-bold">
                                <UsersRound className="h-3 w-3" />
                                +{item.anggotaRombongan.length}
                                {expanded ? <ChevronDown className="h-3 w-3 ml-0.5" /> : <ChevronRight className="h-3 w-3 ml-0.5" />}
                            </span>
                        )}
                        {isVip && jumlahPengikutVip > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100/80 text-amber-800 px-2 py-0.5 text-[10px] font-bold border border-amber-200">
                                <UsersRound className="h-3 w-3" />
                                +{jumlahPengikutVip} Rombongan
                            </span>
                        )}
                    </div>
                </TableCell>
                <TableCell className="px-3 py-2.5 text-slate-600">{item.asalInstansi || "-"}</TableCell>
                <TableCell className="px-3 py-2.5 text-slate-600 text-xs">{item.email || "-"}</TableCell>
                <TableCell className="px-3 py-2.5 text-slate-600 truncate max-w-[150px]">{item.tujuanKunjungan || item.tujuanVip || "-"}</TableCell>
                <TableCell className="px-3 py-2.5 text-slate-600">{item.karyawanDituju || "Direksi / Manajemen"}</TableCell>
                <TableCell className="px-3 py-2.5 text-xs" suppressHydrationWarning>{fmtDt(item.waktuCheckIn)}</TableCell>
                <TableCell className="px-3 py-2.5 text-xs" suppressHydrationWarning>{fmtDt(item.waktuCheckOut)}</TableCell>

                <TableCell>
                    <div className="flex flex-col gap-1">
                        {(() => {
                            // Pakai labelStatusTamu dari lib/label-status.ts — satu sumber
                            // yang menormalkan status lama (DISETUJUI/DI_AREA_GEDUNG/DI_LOBBY/
                            // BERTEMU_KARYAWAN) & baru (MENUNGGU_CHECKIN/DI_AREA_TUJUAN/dst).
                            const l = labelStatusTamu(item.statusAkses, item.subPosisi, item.gedungTerakhir);
                            return (
                                <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold ring-1 w-fit ${l.kelas}`}>
                                    {l.teks}
                                </span>
                            );
                        })()}

                        {terlambat && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-red-600 bg-red-50 border border-red-200 rounded-md px-1.5 py-0.5 w-fit whitespace-nowrap">
                                ⚠️ {terlambat}
                            </span>
                        )}
                    </div>
                </TableCell>
                

                <TableCell>
                    {(() => {
                        // Kolom "Aksi" menampilkan AKSI TERAKHIR dari RiwayatStatusTamu
                        // (join di /api/satpam/tamu). Label pakai bahasa Indonesia yang
                        // sama dengan dialog hasil scan, ditambah gedung bila ada.
                        const a = item.aksiTerakhir;
                        if (!a?.aksi) {
                            return <span className="text-xs text-slate-400">-</span>;
                        }
                        const LABEL: Record<string, string> = {
                            CHECKIN_UTAMA: "Check-in Utama",
                            CHECKOUT_UTAMA: "Check-out Utama",
                            CHECKIN_AREA: "Check-in Area",
                            CHECKOUT_AREA: "Check-out Area",
                            CHECKIN_LOBBY: "Check-in Lobby",
                            CHECKOUT_LOBBY: "Check-out Lobby",
                            SCAN_DITOLAK: "Scan ditolak",
                            PERUBAHAN_ADMIN: "Perubahan admin",
                        };
                        const teks = LABEL[a.aksi] ?? a.aksi;
                        const tolak = a.aksi === "SCAN_DITOLAK";
                        return (
                            <div className="flex flex-col gap-0.5">
                                <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 w-fit ${tolak ? "bg-red-100 text-red-700 ring-red-200" : "bg-slate-100 text-slate-700 ring-slate-200"}`}>
                                    {teks}{a.gedung ? ` ${a.gedung}` : ""}
                                </span>
                            </div>
                        );
                    })()}
                </TableCell>
                
                <TableCell className="text-center" onClick={(e) => e.stopPropagation()}>
                    <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => { setTamuTerpilih(item); setModalAction("detail"); }}>
                        <Eye className="h-4 w-4" />
                    </Button>
                </TableCell>
            </TableRow>
            {hasRombonganReguler && expanded && (
                <RombonganExpandRow anggota={item.anggotaRombongan} colSpan={12} />
            )}
        </>
    );
}