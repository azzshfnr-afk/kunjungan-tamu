"use client";

import React, { useState } from "react";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Navbar } from "@/components/Navbar";
import { 
    Search, QrCode, MapPin, Calendar, Users, 
    Mail, Phone, ChevronUp, Map, Building2, CreditCard, ShieldAlert 
} from "lucide-react";

const LABEL_STATUS_AKSES: Record<string, string> = {
    MENUNGGU_PERSETUJUAN: "Menunggu Persetujuan",
    DISETUJUI: "Disetujui",
    DITOLAK: "Ditolak",
    DIBATALKAN: "Dibatalkan",
    DI_KAWASAN: "Di Kawasan",
    DI_AREA_GEDUNG: "Di Area Gedung",
    DI_LOBBY: "Di Lobby",
    BERTEMU_KARYAWAN: "Bertemu Karyawan",
    SELESAI: "Selesai (Check-out)",
};

const WARNA_STATUS_AKSES: Record<string, string> = {
    MENUNGGU_PERSETUJUAN: "bg-amber-500",
    DISETUJUI: "bg-blue-600",
    DITOLAK: "bg-red-500",
    DIBATALKAN: "bg-gray-500",
    DI_KAWASAN: "bg-green-600",
    DI_AREA_GEDUNG: "bg-green-600",
    DI_LOBBY: "bg-green-600",
    BERTEMU_KARYAWAN: "bg-green-700",
    SELESAI: "bg-slate-600",
};

const LABEL_GATE_CEK: Record<string, string> = {
    GATE_UTAMA: "Gate Utama",
    GATE_AREA: "Gate Area Gedung",
    GATE_LOBBY: "Gate Lobby Gedung",
    CHECK_IN: "Check-in (Bertemu Karyawan)",
    CHECK_OUT: "Check-out",
};

function labelStatusAkses(s: string | null | undefined): string {
    return (s && LABEL_STATUS_AKSES[s]) || "Menunggu";
}
function warnaStatusAkses(s: string | null | undefined): string {
    return (s && WARNA_STATUS_AKSES[s]) || "bg-gray-400";
}
export default function CekKunjunganPage() {
    const [emailSearch, setEmailSearch] = useState("");
    const [isSearching, setIsSearching] = useState(false);
    const [hasilKunjungan, setHasilKunjungan] = useState<any[]>([]);
    const [expandedIndex, setExpandedIndex] = useState<number | null>(0);

    // Kirim ulang & ubah email (per kunjungan)
    const [kirimUlangLoading, setKirimUlangLoading] = useState<number | null>(null);
    const [ubahEmailVisit, setUbahEmailVisit] = useState<number | null>(null);
    const [ubahAnggotaId, setUbahAnggotaId] = useState<string>(""); // "" = ketua
    const [ubahEmailBaru, setUbahEmailBaru] = useState<string>("");
    const [ubahLoading, setUbahLoading] = useState(false);

    const handleKirimUlang = async (visitId: number) => {
        setKirimUlangLoading(visitId);
        try {
            const res = await fetch("/api/tamu/kirim-ulang", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email: emailSearch }),
            });
            const hasil = await res.json();
            alert(hasil.message ?? (res.ok ? "Tiket sedang dikirim ulang." : "Gagal mengirim ulang tiket."));
        } catch {
            alert("Gagal menghubungi server. Coba lagi.");
        } finally {
            setKirimUlangLoading(null);
        }
    };

    const handleUbahEmail = async (visitId: number) => {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ubahEmailBaru.trim())) {
            return alert("Masukkan email baru yang valid (mengandung @).");
        }
        setUbahLoading(true);
        try {
            const res = await fetch("/api/tamu/email", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    kunjunganId: visitId,
                    anggotaId: ubahAnggotaId === "" ? null : Number(ubahAnggotaId),
                    emailBaru: ubahEmailBaru.trim().toLowerCase(),
                }),
            });
            const hasil = await res.json();
            alert(hasil.message ?? (res.ok ? "Email diperbarui." : "Gagal memperbarui email."));
            if (res.ok) {
                setUbahEmailVisit(null);
                setUbahEmailBaru("");
                setUbahAnggotaId("");
            }
        } catch {
            alert("Gagal menghubungi server. Coba lagi.");
        } finally {
            setUbahLoading(false);
        }
    };
    const handleCariKunjungan = async () => {
        if (!emailSearch) return alert("Masukkan email terlebih dahulu!");
        setIsSearching(true);
        setHasilKunjungan([]); 
        setExpandedIndex(0); 
        try {
            const response = await fetch(`/api/tamu?email=${emailSearch}`);
            const result = await response.json();
            if (response.ok && Array.isArray(result.data)) {
                const kumpulanKunjunganFormatted = result.data.map((dbData: any) => {
                    if (!dbData) return null;
                    const rombonganValid = (dbData.anggotaRombongan || []).filter(
                        (a: any) => a && a.nama && a.nama !== "-" && a.nama.trim() !== ""
                    );
                    const daftarTamu = [
                        { nama: dbData.namaTamu || "Tanpa Nama", noUrut: 1, role: "Tamu Utama", statusAkses: dbData.statusAkses },
                        ...rombonganValid.map((a: any, index: number) => ({
                            nama: a.nama,
                            noUrut: index + 2,
                            role: "Rombongan",
                            statusAkses: a.statusAkses
                        }))
                    ];
                    return {
                        ...dbData,
                        idKunjungan: `PKC-${String(dbData.id || "").padStart(4, '0')}`, 
                        tamu: daftarTamu,
                        jumlahTamu: daftarTamu.length,
                    };
                }).filter(Boolean); 
                setHasilKunjungan(kumpulanKunjunganFormatted);
            } else {
                alert(result.message || "Data kunjungan tidak ditemukan.");
            }
        } catch (error) {
            console.error("Error fetching data:", error);
            alert("Terjadi kesalahan saat mencari data.");
        } finally {
            setIsSearching(false);
        }
    };
    const toggleExpand = (index: number) => {
        setExpandedIndex(expandedIndex === index ? null : index);
    };
    const formatTanggalAman = (dateString: any) => {
        if (!dateString) return "-";
        try {
            const d = new Date(dateString);
            if (isNaN(d.getTime())) return "-";
            return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
        } catch (e) {
            return "-";
        }
    };
    const formatJamAman = (dateString: any) => {
        if (!dateString) return "-";
        try {
            const d = new Date(dateString);
            if (isNaN(d.getTime())) return "-";
            return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + " WIB";
        } catch (e) {
            return "-";
        }
    };
    return (
        <div className="min-h-screen bg-gray-50">
            <Navbar halamanAktif="cek-kunjungan" />
            <div className="max-w-4xl mx-auto px-4 pt-10 pb-16">
                <div className="text-center mb-8">
                    <h1 className="text-3xl font-bold text-gray-900 mb-2">Cek Data Kunjungan</h1>
                    <p className="text-gray-500">Masukkan email untuk melihat daftar dan status kunjungan Anda</p>
                </div>
                <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 mb-10 max-w-3xl mx-auto">
                    <div className="flex flex-col sm:flex-row gap-3">
                        <div className="flex-1">
                            <Input 
                                type="email" 
                                placeholder="contoh@gmail.com" 
                                className="h-12 w-full text-base"
                                value={emailSearch}
                                onChange={(e) => setEmailSearch(e.target.value)}
                                onKeyDown={(e) => e.key === 'Enter' && handleCariKunjungan()}
                            />
                        </div>
                        <Button 
                            className="bg-green-600 hover:bg-green-700 text-white h-12 px-8 shadow-sm"
                            onClick={handleCariKunjungan}
                            disabled={isSearching}
                        >
                            <Search className="w-4 h-4 mr-2" />
                            {isSearching ? "Mencari..." : "Cek Kunjungan"}
                        </Button>
                    </div>
                </div>

                {hasilKunjungan.length > 0 && (
                    <div className="max-w-3xl mx-auto animate-in fade-in slide-in-from-bottom-4 duration-500 space-y-6">
                        <h3 className="font-bold text-lg text-gray-900 mb-1">
                            Daftar Riwayat Kunjungan ({hasilKunjungan.length})
                        </h3>
                        {hasilKunjungan.map((kunjungan, idx) => {
                            const isOpen = expandedIndex === idx;
                            return (
                                <div key={kunjungan.id || idx} className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                                    <div 
                                        className="p-5 border-b border-gray-100 relative cursor-pointer hover:bg-gray-50 transition-colors" 
                                        onClick={() => toggleExpand(idx)}
                                    >
                                        <div className="flex justify-between items-start mb-3">
                                            <div>
                                                <h2 className="text-lg font-bold text-blue-600 tracking-wide">{kunjungan.idKunjungan}</h2>
                                                <p className="text-sm font-bold text-gray-800 mt-0.5">{kunjungan.namaTamu}</p>
                                            </div>
                                            <div className="flex items-center gap-3">
                                                <span className={`text-xs font-semibold px-3 py-1 rounded-full text-white ${warnaStatusAkses(kunjungan.statusAkses)}`}>
                                                    {/* Status ini = status pribadi tamu utama. Bila tamu utama sudah
                                                        check-out tapi masih ada anggota di dalam, tegaskan bahwa
                                                        kunjungan belum selesai keseluruhan. */}
                                                    {kunjungan.statusAkses === "SELESAI" && kunjungan.selesaiKeseluruhan === false
                                                        ? "Tamu utama selesai · menunggu peserta lain"
                                                        : labelStatusAkses(kunjungan.statusAkses)}
                                                </span>
                                                <ChevronUp className={`w-5 h-5 text-gray-500 transition-transform duration-300 ${!isOpen ? 'rotate-180' : ''}`}/>
                                            </div>
                                        </div>
                                        <div className="flex flex-wrap items-center gap-y-2 gap-x-4 text-gray-600 font-medium text-xs">
                                            <div className="flex items-center gap-1.5">
                                                <Building2 className="w-4 h-4 text-gray-400" /> 
                                                {kunjungan.departemen || kunjungan.divisiTujuan || "Dept"} - {kunjungan.karyawanDituju || "-"}
                                            </div>
                                            <div className="flex items-center gap-1.5">
                                                <MapPin className="w-4 h-4 text-gray-400" /> 
                                                {kunjungan.gedungTujuan || "-"}
                                            </div>
                                            <div className="flex items-center gap-1.5">
                                                <Users className="w-4 h-4 text-gray-400" /> 
                                                {kunjungan.jumlahTamu || 1} Orang
                                            </div>
                                            <div className="flex flex-col sm:flex-row sm:items-center gap-2 text-blue-700 bg-blue-50/50 p-2.5 rounded-lg border border-blue-100 w-full mt-2">
                                                <div className="flex items-center gap-2">
                                                    <div className="bg-blue-600 text-white text-[9px] px-1 py-0.2 rounded font-bold uppercase">In</div>
                                                    <Calendar className="w-3.5 h-3.5" />
                                                    <span className="text-xs font-semibold">
                                                        {formatTanggalAman(kunjungan.waktuCheckIn)} {kunjungan.waktuCheckIn && "|"} {formatJamAman(kunjungan.waktuCheckIn)}
                                                    </span>
                                                </div>
                                                <div className="hidden sm:block text-blue-300">|</div>
                                                <div className="flex items-center gap-2">
                                                    <div className="bg-red-500 text-white text-[9px] px-1 py-0.2 rounded font-bold uppercase">Out</div>
                                                    <Calendar className="w-3.5 h-3.5" />
                                                    <span className="text-xs font-semibold">
                                                        {formatTanggalAman(kunjungan.waktuCheckOut)} {kunjungan.waktuCheckOut && "|"} {formatJamAman(kunjungan.waktuCheckOut)}
                                                    </span>
                                                </div>
                                            </div>
                                        </div>
                                    </div>

                                    {isOpen && (
                                        <div className="animate-in slide-in-from-top-2 duration-300 ease-in-out bg-white">
                                            <div className="p-5 grid grid-cols-1 md:grid-cols-3 gap-4 border-b border-gray-100">
                                                <div className="flex items-center gap-3 bg-gray-50 px-4 py-3 rounded-lg border border-gray-100">
                                                    <Mail className="w-5 h-5 text-gray-700 shrink-0" />
                                                    <span className="text-sm font-medium text-gray-800 truncate">{kunjungan.email || "-"}</span>
                                                </div>
                                                <div className="flex items-center gap-3 bg-gray-50 px-4 py-3 rounded-lg border border-gray-100">
                                                    <Phone className="w-5 h-5 text-gray-700 shrink-0" />
                                                    <span className="text-sm font-medium text-gray-800">{kunjungan.noTelp || "-"}</span>
                                                </div>
                                                <div className="flex items-center gap-3 bg-gray-50 px-4 py-3 rounded-lg border border-gray-100">
                                                    <CreditCard className="w-5 h-5 text-gray-700 shrink-0" />
                                                    <span className="text-sm font-medium text-gray-800">{kunjungan.nik || "-"}</span>
                                                </div>
                                            </div>
                                            <div className="px-5 pt-4">
                                                <div className="bg-slate-50 p-3 rounded-lg text-xs text-slate-600 italic border">
                                                    <span className="font-bold not-italic text-slate-500 block mb-0.5">Perihal Kunjungan:</span>
                                                    "{kunjungan.tujuanKunjungan || kunjungan.tujuanVip || "Tidak ada catatan perihal"}"
                                                </div>
                                            </div>
                                            <div className="p-5 border-b border-gray-100">
                                                <h4 className="font-bold text-gray-900 mb-3 text-sm">Data Anggota Tamu</h4>
                                                <div className="space-y-2">
                                                    {kunjungan.tamu?.map((t: any, i: number) => (
                                                        <div key={i} className="flex items-center justify-between p-3 rounded-xl border border-gray-200 bg-white">
                                                            <div className="flex items-center gap-3">
                                                                <div className="bg-gray-100 text-gray-800 font-bold w-9 h-9 rounded-lg flex flex-col items-center justify-center shrink-0 border text-xs">
                                                                    <span className="text-[9px] uppercase text-gray-400 font-medium">No</span>
                                                                    <span className="leading-none mt-0.5">{t.noUrut}</span>
                                                                </div>
                                                                <div>
                                                                    <p className="font-bold text-gray-900 text-xs">{t.nama}</p>
                                                                    <p className="text-[10px] text-gray-500">{t.role}</p>
                                                                </div>
                                                            </div>
                                                            <span className={`text-white text-[10px] font-medium px-2.5 py-0.5 rounded-full shadow-sm ${warnaStatusAkses(t.statusAkses)}`}>
                                                                {labelStatusAkses(t.statusAkses)}
                                                            </span>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 bg-gray-50">
                                                <div className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-sm flex flex-col">
                                                    <div className="flex items-center gap-2 px-4 py-3 border-b border-gray-100 bg-blue-50/50 text-blue-800 font-semibold text-sm">
                                                        <MapPin className="w-4 h-4" /> Pos Penjagaan (Gate Utama)
                                                    </div>
                                                    <div className="p-4 flex-1 flex flex-col">
                                                        <p className="text-xs text-gray-600 mb-4 leading-relaxed flex-1">
                                                            Silakan menuju Gate Utama PT Pupuk Kujang untuk melakukan penukaran QR Code dengan Kartu Akses NFC.
                                                        </p>
                                                        <Button 
                                                            className="w-full bg-blue-600 hover:bg-blue-700 text-white text-xs h-9"
                                                            onClick={() => {
                                                                const lokasiStatis = "Gate Utama PT Pupuk Kujang";
                                                                const queryUrl = encodeURIComponent(lokasiStatis);
                                                                window.open(`https://maps.app.goo.gl/pbYErui1ZP4aZvvM9`, '_blank');
                                                            }}
                                                        >
                                                            <MapPin className="w-4 h-4 mr-2" /> Buka di Maps
                                                        </Button>
                                                    </div>
                                                </div>
                                                <div className="bg-white rounded-xl border border-yellow-200 overflow-hidden shadow-sm flex flex-col">
                                                    <div className="flex items-center gap-2 px-4 py-3 border-b border-yellow-100 bg-yellow-50 text-yellow-800 font-semibold text-sm">
                                                        <ShieldAlert className="w-4 h-4" /> Syarat Kunjungan
                                                    </div>
                                                    <div className="p-4 flex-1 flex flex-col gap-2">
                                                        <p className="text-xs text-gray-600 leading-relaxed">
                                                            Harap membawa <strong>KTP fisik asli</strong> yang didaftarkan pada form registrasi untuk ditukar menjadi <strong>Kartu Akses Masuk</strong>.
                                                        </p>
                                                        <p className="text-[11px] text-red-600 font-medium bg-red-50 p-2 rounded border border-red-100 mt-auto">
                                                            ⚠️ QR Code ini hanya berlaku pada hari kunjungan yang telah dikonfirmasi.
                                                        </p>
                                                    </div>
                                                </div>
                                                <div className="bg-white rounded-xl border border-green-500 overflow-hidden shadow-sm flex flex-col">
                                                    <div className="flex items-center justify-between px-4 py-3 border-b border-green-100 bg-green-50/80 text-green-800 font-semibold text-sm">
                                                        <div className="flex items-center gap-2">
                                                            <Mail className="w-4 h-4" /> Tiket Digital (QR via Email)
                                                        </div>
                                                    </div>
                                                    <div className="p-4 flex-1 flex flex-col text-center">
                                                        {["DISETUJUI","DI_KAWASAN","DI_AREA_GEDUNG","DI_LOBBY","BERTEMU_KARYAWAN","SELESAI"].includes(kunjungan.statusAkses) ? (
                                                            <>
                                                                <p className="text-[11px] text-gray-600 leading-relaxed mb-3">
                                                                    QR tiket dikirim ke <strong>email tiap peserta</strong> (tamu utama &amp; anggota). Tiap orang memakai QR sendiri lalu verifikasi wajahnya di kiosk gate.
                                                                </p>
                                                                <Button
                                                                    className="w-full bg-green-600 hover:bg-green-700 text-white text-xs h-9 mb-2"
                                                                    disabled={kirimUlangLoading === kunjungan.id}
                                                                    onClick={() => handleKirimUlang(kunjungan.id)}
                                                                >
                                                                    <Mail className="w-4 h-4 mr-2" />
                                                                    {kirimUlangLoading === kunjungan.id ? "Mengirim…" : "Kirim ulang tiket"}
                                                                </Button>
                                                                {ubahEmailVisit === kunjungan.id ? (
                                                                    <div className="mt-1 text-left border-t border-gray-100 pt-3 space-y-2">
                                                                        <label className="block text-[11px] font-semibold text-gray-700">Peserta</label>
                                                                        <select
                                                                            className="w-full text-xs border border-gray-200 rounded-lg px-2 py-2 bg-gray-50"
                                                                            value={ubahAnggotaId}
                                                                            onChange={(e) => setUbahAnggotaId(e.target.value)}
                                                                        >
                                                                            <option value="">{kunjungan.namaTamu} (Tamu Utama)</option>
                                                                            {(kunjungan.anggotaRombongan || []).map((a: any) => (
                                                                                <option key={a.id} value={String(a.id)}>{a.nama} (Anggota)</option>
                                                                            ))}
                                                                        </select>
                                                                        <label className="block text-[11px] font-semibold text-gray-700">Email baru</label>
                                                                        <Input
                                                                            type="email"
                                                                            placeholder="email-baru@contoh.com"
                                                                            value={ubahEmailBaru}
                                                                            onChange={(e) => setUbahEmailBaru(e.target.value)}
                                                                            className="text-xs h-9"
                                                                        />
                                                                        <p className="text-[10px] text-amber-700 bg-amber-50 border border-amber-100 rounded p-1.5 leading-tight">
                                                                            Tiket baru akan dikirim ke email baru ini. Pastikan alamatnya benar.
                                                                        </p>
                                                                        <div className="flex gap-2">
                                                                            <Button
                                                                                className="flex-1 bg-blue-600 hover:bg-blue-700 text-white text-xs h-8"
                                                                                disabled={ubahLoading}
                                                                                onClick={() => handleUbahEmail(kunjungan.id)}
                                                                            >
                                                                                {ubahLoading ? "Menyimpan…" : "Simpan & kirim"}
                                                                            </Button>
                                                                            <Button
                                                                                variant="outline"
                                                                                className="flex-1 text-xs h-8"
                                                                                disabled={ubahLoading}
                                                                                onClick={() => { setUbahEmailVisit(null); setUbahEmailBaru(""); setUbahAnggotaId(""); }}
                                                                            >
                                                                                Batal
                                                                            </Button>
                                                                        </div>
                                                                    </div>
                                                                ) : (
                                                                    <button
                                                                        className="text-[11px] text-blue-600 hover:underline font-medium"
                                                                        onClick={() => { setUbahEmailVisit(kunjungan.id); setUbahAnggotaId(""); setUbahEmailBaru(""); }}
                                                                    >
                                                                        Email salah? Ubah email peserta
                                                                    </button>
                                                                )}
                                                            </>
                                                        ) : (
                                                            <div className="py-6">
                                                                <QrCode className="w-10 h-10 text-gray-300 mx-auto mb-2" />
                                                                <p className="text-[11px] text-gray-500 leading-relaxed">
                                                                    {kunjungan.statusAkses === "MENUNGGU_PERSETUJUAN"
                                                                        ? "Tiket QR akan dikirim ke email tiap peserta setelah kunjungan disetujui. Mohon tunggu email konfirmasi."
                                                                        : kunjungan.statusAkses === "DITOLAK" || kunjungan.statusAkses === "DIBATALKAN"
                                                                            ? "Kunjungan tidak disetujui — tidak ada tiket akses."
                                                                            : "Tiket akses belum tersedia."}
                                                                </p>
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}

                {hasilKunjungan.length === 0 && !isSearching && (
                    <p className="text-center text-sm text-gray-400 italic mt-10">
                        Masukkan email di atas untuk memuat daftar seluruh riwayat kunjungan Anda.
                    </p>
                )}
            </div>
        </div>
    );
}