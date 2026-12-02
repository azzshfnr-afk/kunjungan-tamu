"use client";

import { useState, useEffect, useCallback } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Calendar, Search, Filter } from "lucide-react";

type GuestType = "regular" | "vip";

interface GuestHariIni {
  id: number;
  name: string;
  asalInstansi: string;
  tujuanKunjungan: string;
  departemen: string;
  visitTime: string;
  tipeTamu: GuestType;
  phone: string;
  karyawan: string;
  statusAkses: string;
}

interface Props {
  departemen: string | null;
}

function getInitials(name: string) {
  return name.split(" ").slice(0, 2).map((n) => n[0]).join("").toUpperCase();
}

function isToday(date: Date) {
  const opts: Intl.DateTimeFormatOptions = {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  };
  const today = new Date();
  return (
    date.toLocaleDateString("id-ID", opts) ===
    today.toLocaleDateString("id-ID", opts)
  );
}

function normalizeDept(s: string | null | undefined) {
  return (s ?? "").trim().toLowerCase();
}

/** Jam check-in HH:mm (titik-dua) zona Asia/Jakarta, dari ISO waktu check-in. */
function jamCheckIn(iso: string | null | undefined, fallback: string): string {
  if (!iso) return fallback;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return fallback;
  return d.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  });
}

function labelStatus(s: string) {
  switch (s) {
    case "MENUNGGU_PERSETUJUAN": return { teks: "Menunggu", cls: "bg-orange-100 text-orange-700 border border-orange-200" };
    case "DISETUJUI": return { teks: "Disetujui", cls: "bg-green-100 text-green-700 border border-green-200" };
    case "DITOLAK": return { teks: "Ditolak", cls: "bg-red-100 text-red-700 border border-red-200" };
    case "DIBATALKAN": return { teks: "Dibatalkan", cls: "bg-slate-100 text-slate-600 border border-slate-200" };
    case "DI_KAWASAN":
    case "DI_AREA_GEDUNG":
    case "DI_LOBBY":
    case "BERTEMU_KARYAWAN":
      return { teks: "Dalam Kawasan", cls: "bg-blue-100 text-blue-700 border border-blue-200" };
    case "SELESAI": return { teks: "Selesai", cls: "bg-slate-100 text-slate-600 border border-slate-200" };
    default: return { teks: s || "-", cls: "bg-slate-100 text-slate-600 border border-slate-200" };
  }
}

function GuestCard({ guest }: { guest: GuestHariIni }) {
  const isVip = guest.tipeTamu === "vip";
  const status = labelStatus(guest.statusAkses);
  return (
    <Card className="border shadow-sm hover:shadow-md transition-all duration-150">
      <CardContent className="p-4">
        <div className="flex items-start justify-between mb-3">
          <div className="flex items-center gap-3">
            <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${isVip ? "bg-amber-100 text-amber-800" : "bg-blue-100 text-blue-800"}`}>
              {getInitials(guest.name)}
            </div>
            <div>
              <p className="font-semibold text-slate-800 leading-tight">{guest.name}</p>
              <p className="text-xs text-slate-400">{guest.phone}</p>
            </div>
          </div>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium shrink-0 ${isVip ? "bg-amber-100 text-amber-700 border border-amber-200" : "bg-blue-100 text-blue-700 border border-blue-200"}`}>
            {isVip ? "★ VIP" : "Reguler"}
          </span>
        </div>

        <div className="rounded-lg bg-slate-50 p-3 space-y-1.5 text-xs">
          <div className="flex justify-between">
            <span className="text-slate-400">Asal Instansi</span>
            <span className="text-slate-700 font-medium text-right max-w-[60%]">{guest.asalInstansi}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Karyawan Dituju</span>
            <span className="text-slate-700 font-medium text-right max-w-[60%]">{guest.karyawan}</span>
          </div>
          <div className="flex justify-between border-t border-slate-200 pt-1.5 mt-1">
            <span className="text-slate-400">Jam Check-in</span>
            <span className="text-orange-600 font-semibold">{guest.visitTime}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Status</span>
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${status.cls}`}>
              {status.teks}
            </span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export default function TamuMenungguClient({ departemen }: Props) {
  const [guests, setGuests] = useState<GuestHariIni[]>([]);
  const [search, setSearch] = useState("");
  const [filterType, setFilterType] = useState<"all" | GuestType>("all");
  const [filterStatus, setFilterStatus] = useState<"semua" | "menunggu" | "disetujui" | "ditolak">("semua");
  const [isFetching, setIsFetching] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchTamu = useCallback(async () => {
    try {
      setError(null);
      const res = await fetch("/api/tamu");
      if (!res.ok) throw new Error("Gagal mengambil data tamu.");
      const data: any[] = await res.json();
      const deptSaya = normalizeDept(departemen);

      const hariIni: GuestHariIni[] = data
        .filter((t) => {
          const raw = t.tanggalKunjungan || t.visitDate;
          if (!raw) return false;
          if (!isToday(new Date(raw))) return false;
          if (deptSaya && normalizeDept(t.departemen) !== deptSaya) return false;
          return true;
        })
        .map((t) => ({
          id: t.id,
          name: t.name || t.namaTamu || "-",
          asalInstansi: t.asalInstansi || t.instansi || "-",
          tujuanKunjungan: t.tujuanKunjungan || "-",
          departemen: t.departemen || "-",
          visitTime: jamCheckIn(t.visitDate, t.visitTime || "-"),
          tipeTamu: (t.tipeTamu === "vip" ? "vip" : "regular") as GuestType,
          phone: t.phone || "-",
          karyawan: t.karyawan || t.karyawanDituju || "-",
          statusAkses: t.statusAkses || "MENUNGGU_PERSETUJUAN",
        }))
        .sort((a, b) => a.visitTime.localeCompare(b.visitTime));

      setGuests(hariIni);
    } catch (err: any) {
      setError(err.message || "Terjadi kesalahan.");
    } finally {
      setIsFetching(false);
    }
  }, [departemen]);

  useEffect(() => {
    fetchTamu();
    const interval = setInterval(fetchTamu, 60_000);
    return () => clearInterval(interval);
  }, [fetchTamu]);

  const filtered = guests.filter((g) => {
    const q = search.toLowerCase();
    const matchSearch =
      g.name.toLowerCase().includes(q) ||
      g.asalInstansi.toLowerCase().includes(q) ||
      g.karyawan.toLowerCase().includes(q);
    const matchType = filterType === "all" || g.tipeTamu === filterType;
    const matchStatus =
      filterStatus === "semua" ? true :
      filterStatus === "menunggu" ? g.statusAkses === "MENUNGGU_PERSETUJUAN" :
      filterStatus === "disetujui"
        ? ["DISETUJUI", "DI_KAWASAN", "DI_AREA_GEDUNG", "DI_LOBBY", "BERTEMU_KARYAWAN", "SELESAI"].includes(g.statusAkses)
        : g.statusAkses === "DITOLAK";
    return matchSearch && matchType && matchStatus;
  });

  const total = guests.length;
  const menunggu = guests.filter((g) => g.statusAkses === "MENUNGGU_PERSETUJUAN").length;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-800">Jadwal Tamu Hari Ini</h2>
        <p className="text-sm text-slate-500">
          {departemen ? (
            <>Semua kunjungan hari ini ke departemen <span className="font-semibold text-slate-700">{departemen}</span>.</>
          ) : (
            <span className="text-amber-700">
              Akun Anda belum ditautkan ke departemen manapun. Hubungi administrator sistem.
            </span>
          )}
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
          ⚠️ {error}{" "}
          <button onClick={fetchTamu} className="underline font-medium ml-1">Coba lagi</button>
        </div>
      )}

      {!isFetching && (
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-xl border bg-white p-4 shadow-sm text-center">
            <p className="text-2xl font-bold text-slate-800">{total}</p>
            <p className="text-xs text-slate-500 mt-0.5">Total kunjungan hari ini</p>
          </div>
          <div className="rounded-xl border bg-orange-50 border-orange-200 p-4 shadow-sm text-center">
            <p className="text-2xl font-bold text-orange-600">{menunggu}</p>
            <p className="text-xs text-orange-500 mt-0.5">Menunggu persetujuan</p>
          </div>
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            placeholder="Cari nama, asal instansi, atau karyawan dituju..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-4 text-sm text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-200"
          />
        </div>
        <div className="flex items-center gap-2">
          <Filter className="h-4 w-4 text-slate-400 shrink-0" />
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value as any)}
            className="rounded-lg border border-slate-200 bg-white py-2 px-3 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-200"
          >
            <option value="semua">Semua Status</option>
            <option value="menunggu">Menunggu</option>
            <option value="disetujui">Disetujui</option>
            <option value="ditolak">Ditolak</option>
          </select>
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value as "all" | GuestType)}
            className="rounded-lg border border-slate-200 bg-white py-2 px-3 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-200"
          >
            <option value="all">Semua Tipe</option>
            <option value="regular">Reguler</option>
            <option value="vip">VIP</option>
          </select>
        </div>
      </div>

      {!isFetching && (
        <p className="text-sm text-slate-500">
          Menampilkan <strong className="text-slate-800">{filtered.length}</strong> dari{" "}
          <strong className="text-slate-800">{total}</strong> tamu
        </p>
      )}

      {isFetching ? (
        <div className="rounded-xl border bg-white py-16 text-center text-sm text-slate-400 shadow-sm animate-pulse">
          Memuat jadwal tamu...
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border bg-white py-16 text-center shadow-sm">
          <Calendar className="h-8 w-8 text-slate-300 mx-auto mb-3" />
          <p className="text-slate-400 text-sm">
            {total === 0
              ? "Tidak ada kunjungan terjadwal hari ini."
              : "Tidak ada tamu yang cocok dengan filter."}
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((guest) => (
            <GuestCard key={guest.id} guest={guest} />
          ))}
        </div>
      )}
    </div>
  );
}
