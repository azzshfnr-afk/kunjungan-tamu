"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Users, Activity, CheckCircle, Clock,
  XCircle, LayoutDashboard, Search, CalendarDays,
  ChevronDown, ChevronRight, UsersRound,
} from "lucide-react";

import { Input } from "@/components/ui/input";
import VipRegistrationDialog from "./VipRegistrationDialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";

type StatusType = "Pending" | "Check-in" | "Selesai" | "Ditolak";
type TipeTamu   = "regular" | "vip";

type AnggotaRombongan = {
  nama: string;
  email: string;
  noTelp: string;
};

type Visitor = {
  id: string;
  name: string;
  instansi: string;
  email: string;
  departemen: string;
  karyawan: string;
  visitDate: Date;
  visitTime: string;
  checkin: string | null;
  checkout: string | null;
  statusDb: string;
  statusAkses: string;
  tipeTamu: TipeTamu;
  anggotaRombongan: AnggotaRombongan[];
};

type VisitorApi = {
  id: string;
  name: string;
  instansi: string;
  email: string;
  departemen: string;
  karyawan: string;
  visitDate: string;
  visitTime: string;
  checkin: string | null;
  checkout: string | null;
  status: string | null;
  statusAkses?: string | null;
  tanggalKunjungan: string | null;
  tipeTamu?: string | null;
  anggotaRombongan?: AnggotaRombongan[];
};

type CardProps = {
  title: string;
  value: number;
  icon: React.ReactNode;
  color?: "blue" | "green" | "yellow" | "red";
};

function getStatus(item: Visitor): StatusType {
  if (item.statusDb === "Ditolak") return "Ditolak";
  if (item.checkin && item.checkout) return "Selesai";
  if (item.checkin && !item.checkout) return "Check-in";
  return "Pending";
}

function formatJam(isoString: string | null): string | null {
  if (!isoString) return null;
  try {
    const date = new Date(isoString);
    if (isNaN(date.getTime())) return null;
    return date.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }) + " WIB";
  } catch {
    return null;
  }
}

function StatCard({ title, value, icon, color = "blue" }: CardProps) {
  const styles = {
    blue:   { hover: "hover:bg-blue-50",   iconBg: "bg-blue-500" },
    green:  { hover: "hover:bg-green-50",  iconBg: "bg-green-500" },
    yellow: { hover: "hover:bg-yellow-50", iconBg: "bg-yellow-400" },
    red:    { hover: "hover:bg-red-50",    iconBg: "bg-red-500" },
  };
  return (
    <div className={`flex items-center justify-between rounded-xl border bg-white p-4 transition hover:shadow-lg ${styles[color].hover}`}>
      <div>
        <p className="text-sm text-gray-600">{title}</p>
        <h2 className="mt-1 text-2xl font-semibold">{value}</h2>
      </div>
      <div className={`rounded-lg p-3 text-white ${styles[color].iconBg}`}>{icon}</div>
    </div>
  );
}

function StatusBadge({ status }: { status: StatusType }) {
  const styles: Record<StatusType, string> = {
    Pending:    "bg-yellow-100 text-yellow-600",
    "Check-in": "bg-blue-100 text-blue-600",
    Selesai:    "bg-green-100 text-green-600",
    Ditolak:    "bg-red-100 text-red-600",
  };
  return (
    <span className={`rounded-full px-2 py-1 text-xs font-medium ${styles[status]}`}>
      {status}
    </span>
  );
}

function TipeBadge({ tipe }: { tipe: TipeTamu }) {
  if (tipe === "vip") {
    return (
      <span className="rounded-full px-2 py-0.5 text-xs font-medium bg-amber-100 text-amber-700 border border-amber-300">
        ★ VIP
      </span>
    );
  }
  return (
    <span className="rounded-full px-2 py-0.5 text-xs font-medium bg-blue-50 text-blue-600 border border-blue-200">
      Reguler
    </span>
  );
}

/** Status yang masih bisa diperpanjang check-out-nya. */
const STATUS_AKTIF_INTERVENSI = [
  "DISETUJUI", "DI_KAWASAN", "DI_AREA_GEDUNG", "DI_LOBBY", "BERTEMU_KARYAWAN",
];

/** Tombol intervensi super admin per tamu (setujui/tolak/perpanjang/ubah jadwal). */
function AksiTamu({
  item,
  onAksi,
  busyId,
}: {
  item: Visitor;
  onAksi: (aksi: string, item: Visitor) => void;
  busyId: string | null;
}) {
  const busy = busyId === item.id;
  const sa = item.statusAkses;
  const bisaPutus = sa === "MENUNGGU_PERSETUJUAN";
  const bisaPerpanjang = STATUS_AKTIF_INTERVENSI.includes(sa);
  const bisaUbahJadwal = sa !== "SELESAI" && sa !== "DITOLAK" && sa !== "DIBATALKAN";
  const bisaBatal = !["SELESAI", "DITOLAK", "DIBATALKAN"].includes(sa);

  const btn = "rounded-lg border px-2 py-1 text-[11px] font-medium disabled:opacity-50 disabled:cursor-not-allowed";
  return (
    <div className="flex flex-wrap gap-1.5" onClick={(e) => e.stopPropagation()}>
      {bisaPutus && (
        <>
          <button disabled={busy} onClick={() => onAksi("SETUJUI", item)} className={`${btn} border-green-200 bg-green-50 text-green-700 hover:bg-green-100`}>Setujui</button>
          <button disabled={busy} onClick={() => onAksi("TOLAK", item)} className={`${btn} border-red-200 bg-red-50 text-red-700 hover:bg-red-100`}>Tolak</button>
        </>
      )}
      {bisaPerpanjang && (
        <button disabled={busy} onClick={() => onAksi("PERPANJANG", item)} className={`${btn} border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100`}>Perpanjang</button>
      )}
      {bisaUbahJadwal && (
        <button disabled={busy} onClick={() => onAksi("UBAH_JADWAL", item)} className={`${btn} border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100`}>Ubah Jadwal</button>
      )}
      {bisaBatal && (
        <button disabled={busy} onClick={() => onAksi("BATAL", item)} className={`${btn} border-orange-200 bg-orange-50 text-orange-700 hover:bg-orange-100`}>Batal</button>
      )}
      {/* Override = kuasa super admin; ditolak server untuk peran KARYAWAN. */}
      <button disabled={busy} onClick={() => onAksi("OVERRIDE", item)} className={`${btn} border-purple-200 bg-purple-50 text-purple-700 hover:bg-purple-100`}>Override</button>
    </div>
  );
}

function RombonganExpandRow({
  anggota,
  colSpan,
}: {
  anggota: AnggotaRombongan[];
  colSpan: number;
}) {
  return (
    <TableRow className="bg-slate-50/80 border-b border-dashed border-slate-200">
      <TableCell colSpan={colSpan} className="py-0 px-0">
        <div className="px-6 py-3">
          <div className="flex items-center gap-2 mb-2.5">
            <UsersRound className="h-3.5 w-3.5 text-slate-400" />
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Anggota Rombongan ({anggota.length} orang)
            </span>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {anggota.map((a, i) => (
              <div
                key={i}
                className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-white px-3 py-2.5 shadow-sm"
              >
                <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[10px] font-bold text-slate-500">
                  {i + 1}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-700">{a.nama}</p>
                  <p className="truncate text-xs text-slate-400">{a.email}</p>
                  <p className="text-xs text-slate-400">{a.noTelp}</p>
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
  onAksi,
  busyId,
}: {
  item: Visitor;
  index: number;
  onAksi: (aksi: string, item: Visitor) => void;
  busyId: string | null;
}) {
  const [expanded, setExpanded] = useState(false);
  const hasRombongan = item.anggotaRombongan && item.anggotaRombongan.length > 0;

  return (
    <>
      <TableRow
        key={item.id}
        className={`${item.tipeTamu === "vip" ? "bg-amber-50 hover:bg-amber-100" : "hover:bg-slate-50"} ${hasRombongan ? "cursor-pointer" : ""} transition-colors`}
        onClick={() => hasRombongan && setExpanded((v) => !v)}
      >
        <TableCell className="text-center">{index + 1}</TableCell>
        <TableCell className="font-mono text-xs font-semibold">PKC-{item.id}</TableCell>
        <TableCell><TipeBadge tipe={item.tipeTamu} /></TableCell>
        <TableCell className="font-medium">
          <div className="flex items-center gap-2">
            {item.name}
            {hasRombongan && (
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                <UsersRound className="h-3 w-3" />
                +{item.anggotaRombongan.length}
              </span>
            )}
          </div>
        </TableCell>
        <TableCell>{item.instansi}</TableCell>
        <TableCell>{item.karyawan}</TableCell>
        <TableCell>{item.departemen}</TableCell>
        <TableCell>
          {item.checkin
            ? <span className="text-blue-600 font-medium">{item.checkin}</span>
            : <span className="text-slate-400">-</span>}
        </TableCell>
        <TableCell>
          {item.checkout
            ? <span className="text-red-600 font-medium">{item.checkout}</span>
            : <span className="text-slate-400">-</span>}
        </TableCell>
        <TableCell><StatusBadge status={getStatus(item)} /></TableCell>
        <TableCell><AksiTamu item={item} onAksi={onAksi} busyId={busyId} /></TableCell>
        <TableCell className="text-center w-8">
          {hasRombongan && (
            <span className="text-slate-400">
              {expanded
                ? <ChevronDown className="h-4 w-4 inline" />
                : <ChevronRight className="h-4 w-4 inline" />}
            </span>
          )}
        </TableCell>
      </TableRow>

      {hasRombongan && expanded && (
        <RombonganExpandRow anggota={item.anggotaRombongan} colSpan={12} />
      )}
    </>
  );
}

function UpcomingRow({
  item,
  index,
  onAksi,
  busyId,
}: {
  item: Visitor;
  index: number;
  onAksi: (aksi: string, item: Visitor) => void;
  busyId: string | null;
}) {
  const [expanded, setExpanded] = useState(false);
  const hasRombongan = item.anggotaRombongan && item.anggotaRombongan.length > 0;

  return (
    <>
      <TableRow
        className={`${item.tipeTamu === "vip" ? "bg-amber-50 hover:bg-amber-100" : "hover:bg-slate-50"} ${hasRombongan ? "cursor-pointer" : ""} transition-colors`}
        onClick={() => hasRombongan && setExpanded((v) => !v)}
      >
        <TableCell className="text-center">{index + 1}</TableCell>
        <TableCell className="font-mono text-xs font-semibold">PKC-{item.id}</TableCell>
        <TableCell><TipeBadge tipe={item.tipeTamu} /></TableCell>
        <TableCell className="font-medium">
          <div className="flex items-center gap-2">
            {item.name}
            {hasRombongan && (
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                <UsersRound className="h-3 w-3" />
                +{item.anggotaRombongan.length}
              </span>
            )}
          </div>
        </TableCell>
        <TableCell>{item.instansi}</TableCell>
        <TableCell>{item.email}</TableCell>
        <TableCell>{item.visitDate.toLocaleDateString("id-ID")}</TableCell>
        <TableCell>{item.karyawan}</TableCell>
        <TableCell><StatusBadge status={getStatus(item)} /></TableCell>
        <TableCell><AksiTamu item={item} onAksi={onAksi} busyId={busyId} /></TableCell>
        <TableCell className="text-center w-8">
          {hasRombongan && (
            <span className="text-slate-400">
              {expanded
                ? <ChevronDown className="h-4 w-4 inline" />
                : <ChevronRight className="h-4 w-4 inline" />}
            </span>
          )}
        </TableCell>
      </TableRow>

      {hasRombongan && expanded && (
        <RombonganExpandRow anggota={item.anggotaRombongan} colSpan={11} />
      )}
    </>
  );
}

export default function Page() {
  const [search, setSearch]               = useState("");
  const [dashboardData, setDashboardData] = useState<Visitor[]>([]);
  const [loading, setLoading]             = useState(true);
  const [error, setError]                 = useState<string | null>(null);
  const [currentDateTime, setCurrentDateTime] = useState(new Date());
  const [selectedYear, setSelectedYear]   = useState<string>(new Date().getFullYear().toString());
  const [busyId, setBusyId]               = useState<string | null>(null);

  // Filter monitoring agregat (Fase 1). Default rentang = hari ini.
  const isoHariIni = new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD lokal
  const [filterDep, setFilterDep]         = useState<string>("");
  const [filterStatus, setFilterStatus]   = useState<string>("");
  const [filterDari, setFilterDari]       = useState<string>(isoHariIni);
  const [filterSampai, setFilterSampai]   = useState<string>(isoHariIni);

  const currentYear = new Date().getFullYear();
  const years = Array.from({ length: 8 }, (_, i) => (currentYear - 2 + i).toString());

  useEffect(() => {
    const interval = setInterval(() => setCurrentDateTime(new Date()), 1000);
    return () => clearInterval(interval);
  }, []);

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/tamu");
      if (!res.ok) throw new Error("Gagal mengambil data");
      const result: VisitorApi[] = await res.json();

      const parsed: Visitor[] = result.map((item) => ({
        id:         item.id,
        name:       item.name,
        instansi:   item.instansi,
        email:      item.email,
        departemen: item.departemen,
        karyawan:   item.karyawan,
        visitTime:  item.visitTime,
        visitDate:  new Date(item.visitDate),
        statusDb:   item.status ?? "Menunggu",
        statusAkses: item.statusAkses ?? "",
        checkin:    formatJam(item.checkin),
        checkout:   formatJam(item.checkout),
        tipeTamu:   item.tipeTamu === "vip" ? "vip" : "regular",
        anggotaRombongan: item.anggotaRombongan ?? [],
      }));

      setDashboardData(parsed);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 30_000);
    return () => clearInterval(interval);
  }, [fetchData]);

  // Intervensi super admin lintas departemen (pakai PATCH /api/tamu yang sudah
  // mengizinkan peran ADMIN). Input waktu lewat prompt "YYYY-MM-DD HH:mm" (WIB)
  // dikirim sebagai tanggal+jam agar server menerapkan offset Asia/Jakarta.
  const pisahWaktu = (s: string): { tgl: string; jam: string } | null => {
    const [tgl, jam] = s.trim().split(/[ T]/);
    if (!tgl || !jam || !/^\d{4}-\d{2}-\d{2}$/.test(tgl) || !/^\d{2}:\d{2}$/.test(jam)) return null;
    return { tgl, jam };
  };

  const handleAksi = async (aksi: string, item: Visitor) => {
    const body: Record<string, unknown> = { idTamu: Number(item.id), aksi };

    if (aksi === "SETUJUI") {
      if (!window.confirm(`Setujui kunjungan ${item.name}?`)) return;
    } else if (aksi === "TOLAK") {
      const alasan = window.prompt(`Alasan penolakan untuk ${item.name}:`, "");
      if (alasan === null) return;
      body.alasan = alasan;
    } else if (aksi === "PERPANJANG") {
      const s = window.prompt("Waktu check-out baru (YYYY-MM-DD HH:mm, WIB):", "");
      if (!s) return;
      const w = pisahWaktu(s);
      if (!w) { alert("Format waktu tidak valid. Contoh: 2026-11-30 17:00"); return; }
      body.tanggalCheckOut = w.tgl; body.jamCheckOut = w.jam;
    } else if (aksi === "UBAH_JADWAL") {
      const sIn = window.prompt("Check-IN baru (YYYY-MM-DD HH:mm, WIB) — kosongkan untuk tetap:", "");
      if (sIn === null) return;
      const sOut = window.prompt("Check-OUT baru (YYYY-MM-DD HH:mm, WIB) — kosongkan untuk tetap:", "");
      if (sOut === null) return;
      if (sIn.trim()) { const w = pisahWaktu(sIn); if (!w) { alert("Format check-in tidak valid."); return; } body.tanggalCheckIn = w.tgl; body.jamCheckIn = w.jam; }
      if (sOut.trim()) { const w = pisahWaktu(sOut); if (!w) { alert("Format check-out tidak valid."); return; } body.tanggalCheckOut = w.tgl; body.jamCheckOut = w.jam; }
      if (!body.tanggalCheckIn && !body.tanggalCheckOut) { alert("Isi minimal salah satu waktu."); return; }
    } else if (aksi === "BATAL") {
      if (!window.confirm(`Batalkan kunjungan ${item.name}?`)) return;
      const alasan = window.prompt("Alasan pembatalan (opsional):", "");
      if (alasan === null) return;
      if (alasan.trim()) body.alasan = alasan.trim();
    } else if (aksi === "OVERRIDE") {
      const opsi = "MENUNGGU_PERSETUJUAN, DISETUJUI, DITOLAK, DIBATALKAN, DI_KAWASAN, DI_AREA_GEDUNG, DI_LOBBY, BERTEMU_KARYAWAN, SELESAI";
      const statusBaru = window.prompt(`Override status ${item.name} ke salah satu:\n${opsi}`, item.statusAkses || "");
      if (!statusBaru) return;
      body.statusBaru = statusBaru.trim().toUpperCase();
      const alasan = window.prompt("Alasan override (opsional):", "");
      if (alasan === null) return;
      if (alasan.trim()) body.alasan = alasan.trim();
    }

    try {
      setBusyId(item.id);
      const res = await fetch("/api/tamu", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      alert(data?.message ?? (res.ok ? "Berhasil." : "Gagal memproses."));
      if (res.ok) await fetchData();
    } catch {
      alert("Terjadi kesalahan saat menghubungi server.");
    } finally {
      setBusyId(null);
    }
  };

  const filteredByYear = dashboardData.filter(
    (item) => item.visitDate.getFullYear().toString() === selectedYear
  );

  const todayString = new Date().toDateString();

  // Daftar departemen unik untuk dropdown filter.
  const departemenList = Array.from(
    new Set(dashboardData.map((d) => d.departemen).filter(Boolean))
  ).sort();

  // Dataset terfilter (monitoring agregat lintas departemen): rentang tanggal +
  // departemen + status + pencarian. Semua dihitung di klien dari data lengkap.
  const dataTerfilter = dashboardData.filter((item) => {
    const tglIso = item.visitDate.toLocaleDateString("en-CA");
    if (filterDari && tglIso < filterDari) return false;
    if (filterSampai && tglIso > filterSampai) return false;
    if (filterDep && item.departemen !== filterDep) return false;
    if (filterStatus && getStatus(item) !== filterStatus) return false;
    const keyword = search.toLowerCase();
    if (!keyword) return true;
    return (
      (item.name || "").toLowerCase().includes(keyword) ||
      String(item.id || "").toLowerCase().includes(keyword) ||
      (item.instansi || "").toLowerCase().includes(keyword)
    );
  });

  // Rekap per departemen (dari hasil filter), diurut terbanyak.
  const perDepartemen = Object.entries(
    dataTerfilter.reduce<Record<string, number>>((acc, i) => {
      const d = i.departemen || "—";
      acc[d] = (acc[d] ?? 0) + 1;
      return acc;
    }, {})
  ).sort((a, b) => b[1] - a[1]);

  const resetFilter = () => {
    setFilterDep(""); setFilterStatus(""); setFilterDari(isoHariIni); setFilterSampai(isoHariIni); setSearch("");
  };

  const upcomingData = filteredByYear.filter((item) => {
    const itemDate    = new Date(item.visitDate.toDateString());
    const currentDate = new Date(todayString);
    const keyword     = search.toLowerCase();
    const matchesSearch =
      (item.name || "").toLowerCase().includes(keyword) ||
      String(item.id || "").toLowerCase().includes(keyword) ||
      (item.instansi || "").toLowerCase().includes(keyword);
    return itemDate > currentDate && matchesSearch;
  });

  const total   = dataTerfilter.length;
  const selesai = dataTerfilter.filter((i) => getStatus(i) === "Selesai").length;
  const pending = dataTerfilter.filter((i) => getStatus(i) === "Pending").length;
  const ditolak = dataTerfilter.filter((i) => getStatus(i) === "Ditolak").length;

  return (
    <div className="flex flex-col space-y-6 w-full">

      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <LayoutDashboard size={16} />
        <span>›</span>
        <span className="font-medium text-foreground">Dashboard Management</span>
      </div>

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="rounded-xl bg-green-100 p-4 text-green-600">
            <LayoutDashboard size={24} />
          </div>
          <div>
            <h1 className="text-2xl font-bold">Dashboard Management</h1>
            <p className="text-sm text-muted-foreground">Monitor tamu periode tahun {selectedYear}</p>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <VipRegistrationDialog onSaved={fetchData} />
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Periode:</span>
            <Select value={selectedYear} onValueChange={setSelectedYear}>
              <SelectTrigger className="w-[160px] h-9">
                <CalendarDays className="mr-2 h-4 w-4 text-muted-foreground" />
                <SelectValue placeholder="Tahun" />
              </SelectTrigger>
              <SelectContent>
                {years.map((year) => (
                  <SelectItem key={year} value={year}>Tahun {year}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <p className="text-sm font-medium border-l pl-4 py-1 hidden md:block">
            {currentDateTime.toLocaleDateString("id-ID", {
              weekday: "long", day: "numeric", month: "long", year: "numeric",
            })}
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600 flex items-center justify-between">
          <span>⚠️ {error}</span>
          <button onClick={fetchData} className="underline font-medium ml-2">Coba lagi</button>
        </div>
      )}

      <Tabs defaultValue="overview" className="w-full flex flex-col">
        <div className="w-full mb-6">
          <TabsList className="h-8 w-fit rounded-lg bg-muted p-1">
            <TabsTrigger value="overview" className="px-4 text-xs transition-all data-[state=active]:bg-white data-[state=active]:text-foreground data-[state=active]:shadow-sm" onClick={() => setSearch("")}>
              <Activity className="mr-2 h-3.5 w-3.5" /> Overview
            </TabsTrigger>
            <TabsTrigger value="visitor" className="px-4 text-xs transition-all data-[state=active]:bg-white data-[state=active]:text-foreground data-[state=active]:shadow-sm" onClick={() => setSearch("")}>
              <Users className="mr-2 h-3.5 w-3.5" /> Visitor (Mendatang)
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="overview" className="flex flex-col space-y-6 m-0 outline-none">
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <StatCard title="Total (hasil filter)" value={loading ? 0 : total}   icon={<Users />}       color="blue" />
            <StatCard title="Selesai"              value={loading ? 0 : selesai} icon={<CheckCircle />} color="green" />
            <StatCard title="Pending"              value={loading ? 0 : pending} icon={<Clock />}       color="yellow" />
            <StatCard title="Ditolak"              value={loading ? 0 : ditolak} icon={<XCircle />}     color="red" />
          </div>

          {/* Filter monitoring agregat lintas departemen */}
          <div className="rounded-xl border bg-background shadow-sm p-4 flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-medium text-muted-foreground">Dari tanggal</label>
              <Input type="date" value={filterDari} onChange={(e) => setFilterDari(e.target.value)} className="h-9 w-40" />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-medium text-muted-foreground">Sampai tanggal</label>
              <Input type="date" value={filterSampai} onChange={(e) => setFilterSampai(e.target.value)} className="h-9 w-40" />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-medium text-muted-foreground">Departemen</label>
              <select value={filterDep} onChange={(e) => setFilterDep(e.target.value)} className="h-9 rounded-md border border-slate-200 bg-white px-2 text-sm">
                <option value="">Semua departemen</option>
                {departemenList.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-medium text-muted-foreground">Status</label>
              <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className="h-9 rounded-md border border-slate-200 bg-white px-2 text-sm">
                <option value="">Semua status</option>
                <option value="Pending">Pending</option>
                <option value="Check-in">Check-in</option>
                <option value="Selesai">Selesai</option>
                <option value="Ditolak">Ditolak</option>
              </select>
            </div>
            <button onClick={resetFilter} className="h-9 rounded-md border border-slate-200 px-3 text-xs font-medium text-slate-600 hover:bg-slate-50">Reset</button>
          </div>

          {perDepartemen.length > 0 && (
            <div className="rounded-xl border bg-background shadow-sm p-4">
              <p className="text-xs font-semibold text-slate-500 mb-2">Rekap per Departemen (hasil filter)</p>
              <div className="flex flex-wrap gap-2">
                {perDepartemen.map(([dep, n]) => (
                  <span key={dep} className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-700">
                    {dep}<span className="font-bold">{n}</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="rounded-xl border bg-background shadow-sm overflow-hidden">
            <div className="flex flex-col sm:flex-row items-center justify-between border-b p-4 gap-4">
              <div>
                <h2 className="font-semibold">Monitoring Kunjungan</h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Pantau kunjungan lintas departemen sesuai filter
                </p>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input placeholder="Cari nama / ID / instansi..." className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} />
              </div>
            </div>

            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[50px] text-center">No</TableHead>
                    <TableHead>ID</TableHead>
                    <TableHead>Tipe</TableHead>
                    <TableHead>Nama</TableHead>
                    <TableHead>Instansi</TableHead>
                    <TableHead>Karyawan</TableHead>
                    <TableHead>Departemen</TableHead>
                    <TableHead>Check-in</TableHead>
                    <TableHead>Check-out</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Aksi</TableHead>
                    <TableHead className="w-8" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loading ? (
                    <TableRow>
                      <TableCell colSpan={12} className="text-center py-10 text-muted-foreground animate-pulse">
                        Memuat data...
                      </TableCell>
                    </TableRow>
                  ) : dataTerfilter.length > 0 ? (
                    dataTerfilter.map((item, index) => (
                      <OverviewRow key={item.id} item={item} index={index} onAksi={handleAksi} busyId={busyId} />
                    ))
                  ) : (
                    <TableRow>
                      <TableCell colSpan={12} className="text-center py-10 text-muted-foreground">
                        Tidak ada kunjungan untuk filter ini.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="visitor" className="flex flex-col m-0 outline-none">
          <div className="rounded-xl border bg-background shadow-sm overflow-hidden">
            <div className="flex flex-col sm:flex-row items-center justify-between border-b p-4 gap-4">
              <div>
                <h2 className="font-semibold">Jadwal Kunjungan Mendatang ({selectedYear})</h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Klik baris rombongan untuk melihat detail anggota
                </p>
              </div>
              <div className="relative w-full sm:w-72">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input placeholder="Cari jadwal mendatang..." className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} />
              </div>
            </div>

            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[50px] text-center">No</TableHead>
                    <TableHead>ID</TableHead>
                    <TableHead>Tipe</TableHead>
                    <TableHead>Nama</TableHead>
                    <TableHead>Instansi</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>Tgl Kunjungan</TableHead>
                    <TableHead>Karyawan Dituju</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Aksi</TableHead>
                    <TableHead className="w-8" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loading ? (
                    <TableRow>
                      <TableCell colSpan={11} className="text-center py-10 text-muted-foreground animate-pulse">
                        Memuat data...
                      </TableCell>
                    </TableRow>
                  ) : upcomingData.length > 0 ? (
                    upcomingData.map((item, index) => (
                      <UpcomingRow key={item.id} item={item} index={index} onAksi={handleAksi} busyId={busyId} />
                    ))
                  ) : (
                    <TableRow>
                      <TableCell colSpan={11} className="text-center py-10 text-muted-foreground">
                        {search ? "Pencarian tidak ditemukan." : `Tidak ada jadwal kunjungan mendatang untuk tahun ${selectedYear}.`}
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}