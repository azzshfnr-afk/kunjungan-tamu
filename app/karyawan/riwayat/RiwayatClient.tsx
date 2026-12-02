"use client";

import { useState, useEffect, useCallback, Fragment } from "react";
import { Search, Filter, X, Clock, MapPin } from "lucide-react";

interface RiwayatItem {
  id: number;
  kodeKunjungan: string | null;
  name: string;
  asalInstansi: string;
  tujuanKunjungan: string;
  departemen: string;
  karyawan: string;
  tanggalKunjungan: string | null;
  waktuCheckIn: string | null;
  aktualCheckIn: string | null;
  aktualCheckOut: string | null;
  statusAkses: string;
  dss: any | null;
  anggotaRombongan: Array<{ nama: string; email: string | null; noTelp: string | null }>;
  riwayatGate: any[];
}

interface LogTap {
  id: number;
  waktuTap: string;
  lokasiTap: string;
  jenisTap: string;
  kartuNfc?: { uidKartu: string; kodeVisual: string } | null;
}

interface Props {
  departemen: string | null;
}

function normalizeDept(s: string | null | undefined) {
  return (s ?? "").trim().toLowerCase();
}

function formatTanggalWaktu(iso: string | null) {
  if (!iso) return "-";
  const d = new Date(iso);
  return d.toLocaleString("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Jakarta",
  });
}

function formatTanggal(iso: string | null) {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  });
}

function labelStatus(s: string) {
  switch (s) {
    case "MENUNGGU_PERSETUJUAN": return { teks: "Menunggu", cls: "bg-orange-100 text-orange-700" };
    case "DISETUJUI": return { teks: "Disetujui", cls: "bg-green-100 text-green-700" };
    case "DITOLAK": return { teks: "Ditolak", cls: "bg-red-100 text-red-700" };
    case "DIBATALKAN": return { teks: "Dibatalkan", cls: "bg-slate-100 text-slate-600" };
    case "DI_KAWASAN":
    case "DI_AREA_GEDUNG":
    case "DI_LOBBY":
    case "BERTEMU_KARYAWAN":
      return { teks: "Dalam Kawasan", cls: "bg-blue-100 text-blue-700" };
    case "SELESAI": return { teks: "Selesai", cls: "bg-emerald-100 text-emerald-700" };
    default: return { teks: s || "-", cls: "bg-slate-100 text-slate-600" };
  }
}

function ModalDetail({ item, onClose }: { item: RiwayatItem; onClose: () => void }) {
  const [log, setLog] = useState<LogTap[] | null>(null);
  const [memuat, setMemuat] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let batal = false;
    (async () => {
      try {
        const res = await fetch(`/api/admin/tracking?tamuId=${item.id}`);
        const body = await res.json();
        if (batal) return;
        if (!res.ok || !body.ok) throw new Error(body.message || "Gagal memuat log.");
        // Urutkan kronologis (lama → baru). API mengembalikan desc.
        const urut = [...(body.data ?? [])].sort(
          (a: LogTap, b: LogTap) =>
            new Date(a.waktuTap).getTime() - new Date(b.waktuTap).getTime()
        );
        setLog(urut);
      } catch (e: any) {
        if (!batal) setErr(e.message || "Gagal memuat log.");
      } finally {
        if (!batal) setMemuat(false);
      }
    })();
    return () => { batal = true; };
  }, [item.id]);

  const status = labelStatus(item.statusAkses);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div
        className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <div>
            <h3 className="text-lg font-semibold text-slate-800">{item.name}</h3>
            <p className="text-sm text-slate-500">
              {item.kodeKunjungan ?? "-"} · {item.departemen}
            </p>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 text-sm">
          <div className="rounded-lg bg-slate-50 p-3">
            <p className="text-xs text-slate-400">Status</p>
            <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-medium ${status.cls}`}>
              {status.teks}
            </span>
          </div>
          <div className="rounded-lg bg-slate-50 p-3">
            <p className="text-xs text-slate-400">Karyawan Dituju</p>
            <p className="font-medium text-slate-700">{item.karyawan}</p>
          </div>
          <div className="rounded-lg bg-slate-50 p-3">
            <p className="text-xs text-slate-400">Keperluan</p>
            <p className="font-medium text-slate-700">{item.tujuanKunjungan}</p>
          </div>
          <div className="rounded-lg bg-slate-50 p-3">
            <p className="text-xs text-slate-400">Jadwal</p>
            <p className="font-medium text-slate-700">{formatTanggalWaktu(item.waktuCheckIn)}</p>
          </div>
          <div className="rounded-lg bg-slate-50 p-3">
            <p className="text-xs text-slate-400">Aktual Check-in</p>
            <p className="font-medium text-slate-700">{formatTanggalWaktu(item.aktualCheckIn)}</p>
          </div>
          <div className="rounded-lg bg-slate-50 p-3">
            <p className="text-xs text-slate-400">Aktual Check-out</p>
            <p className="font-medium text-slate-700">{formatTanggalWaktu(item.aktualCheckOut)}</p>
          </div>
        </div>

        {item.dss && (
          <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
            <p className="text-xs font-semibold text-slate-500 mb-1">Rekomendasi DSS ({item.dss.metode})</p>
            <p>
              Skor <span className="font-semibold">{Number(item.dss.skor).toFixed(3)}</span>
              {item.dss.peringkat != null ? ` · Peringkat ${item.dss.peringkat}` : ""} · {item.dss.rekomendasi}
            </p>
            {item.dss.keputusanKaryawan && (
              <p className="mt-1 text-xs text-slate-500">
                Keputusan: <strong>{item.dss.keputusanKaryawan}</strong>
                {item.dss.diputuskanOleh ? ` oleh ${item.dss.diputuskanOleh}` : ""}
                {item.dss.alasanKeputusan ? ` — ${item.dss.alasanKeputusan}` : ""}
              </p>
            )}
          </div>
        )}

        {item.anggotaRombongan.length > 0 && (
          <div className="mt-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
              Anggota Rombongan ({item.anggotaRombongan.length})
            </p>
            <div className="grid gap-1.5 sm:grid-cols-2 text-xs">
              {item.anggotaRombongan.map((a, i) => (
                <div key={i} className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                  <p className="font-medium text-slate-700">{a.nama}</p>
                  <p className="text-slate-400">{a.email}</p>
                  <p className="text-slate-400">{a.noTelp}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="mt-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
            Riwayat Gate
          </p>
          {item.riwayatGate.length === 0 ? (
            <p className="text-xs text-slate-400 italic">Belum ada aktivitas gate.</p>
          ) : (
            <ul className="space-y-1.5 text-xs">
              {item.riwayatGate.map((g, i) => (
                <li key={i} className="flex items-center gap-2 rounded bg-slate-50 px-3 py-2">
                  <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                  <span className="font-medium text-slate-700">{g.gate}</span>
                  <span className="text-slate-400">· {g.metode}</span>
                  <span className={`ml-auto rounded-full px-2 py-0.5 text-[10px] font-medium ${g.hasil === "DITERIMA" ? "bg-green-100 text-green-700" : g.hasil === "DITOLAK" ? "bg-red-100 text-red-700" : "bg-slate-100 text-slate-600"}`}>
                    {g.hasil}
                  </span>
                  <span className="text-slate-400">{formatTanggalWaktu(g.waktu)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="mt-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
            Log Tracking (NFC / Tap)
          </p>
          {memuat ? (
            <p className="text-xs text-slate-400 animate-pulse">Memuat log...</p>
          ) : err ? (
            <p className="text-xs text-red-500">{err}</p>
          ) : !log || log.length === 0 ? (
            <p className="text-xs text-slate-400 italic">Belum ada log tap.</p>
          ) : (
            <ul className="space-y-1.5 text-xs">
              {log.map((l) => (
                <li key={l.id} className="flex items-center gap-2 rounded bg-slate-50 px-3 py-2">
                  <Clock className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                  <span className="font-medium text-slate-700">{l.lokasiTap}</span>
                  <span className="text-slate-400">· {l.jenisTap}</span>
                  {l.kartuNfc && (
                    <span className="text-slate-400">· kartu {l.kartuNfc.kodeVisual}</span>
                  )}
                  <span className="ml-auto text-slate-400">{formatTanggalWaktu(l.waktuTap)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

export default function RiwayatClient({ departemen }: Props) {
  const [items, setItems] = useState<RiwayatItem[]>([]);
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState<
    "semua" | "disetujui" | "ditolak" | "selesai" | "dibatalkan" | "menunggu"
  >("semua");
  const [memuat, setMemuat] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [dipilih, setDipilih] = useState<RiwayatItem | null>(null);

  const fetchData = useCallback(async () => {
    try {
      setErr(null);
      const res = await fetch("/api/tamu?limit=500");
      if (!res.ok) throw new Error("Gagal memuat data tamu.");
      const data: any[] = await res.json();
      const deptSaya = normalizeDept(departemen);
      const hasil: RiwayatItem[] = data
        .filter((t) => (deptSaya ? normalizeDept(t.departemen) === deptSaya : true))
        .map((t) => ({
          id: t.id,
          kodeKunjungan: t.kodeKunjungan,
          name: t.name || t.namaTamu || "-",
          asalInstansi: t.asalInstansi || t.instansi || "-",
          tujuanKunjungan: t.tujuanKunjungan || "-",
          departemen: t.departemen || "-",
          karyawan: t.karyawan || t.karyawanDituju || "-",
          tanggalKunjungan: t.tanggalKunjungan,
          waktuCheckIn: t.visitDate,
          aktualCheckIn: t.checkin,
          aktualCheckOut: t.checkout,
          statusAkses: t.statusAkses || "MENUNGGU_PERSETUJUAN",
          dss: t.evaluasiDss ?? null,
          anggotaRombongan: t.anggotaRombongan ?? [],
          riwayatGate: t.riwayatGate ?? [],
        }));
      setItems(hasil);
    } catch (e: any) {
      setErr(e.message || "Terjadi kesalahan.");
    } finally {
      setMemuat(false);
    }
  }, [departemen]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const filtered = items.filter((it) => {
    const q = search.toLowerCase();
    const cocokSearch =
      it.name.toLowerCase().includes(q) ||
      it.asalInstansi.toLowerCase().includes(q) ||
      it.tujuanKunjungan.toLowerCase().includes(q) ||
      (it.kodeKunjungan ?? "").toLowerCase().includes(q);
    const cocokStatus =
      filterStatus === "semua" ? true :
      filterStatus === "disetujui" ? ["DISETUJUI", "DI_KAWASAN", "DI_AREA_GEDUNG", "DI_LOBBY", "BERTEMU_KARYAWAN"].includes(it.statusAkses) :
      filterStatus === "selesai" ? it.statusAkses === "SELESAI" :
      filterStatus === "ditolak" ? it.statusAkses === "DITOLAK" :
      filterStatus === "dibatalkan" ? it.statusAkses === "DIBATALKAN" :
      it.statusAkses === "MENUNGGU_PERSETUJUAN";
    return cocokSearch && cocokStatus;
  });

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-800">Riwayat Kunjungan</h2>
        <p className="text-sm text-slate-500">
          {departemen ? (
            <>Seluruh riwayat kunjungan ke departemen <span className="font-semibold text-slate-700">{departemen}</span> — selesai, terlewat, ditolak, dan dibatalkan. Arsip permanen.</>
          ) : (
            <span className="text-amber-700">
              Akun Anda belum ditautkan ke departemen manapun. Hubungi administrator sistem.
            </span>
          )}
        </p>
      </div>

      {err && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
          ⚠️ {err}{" "}
          <button onClick={fetchData} className="underline font-medium ml-1">Coba lagi</button>
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama, asal instansi, tujuan, atau kode kunjungan..."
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
            <option value="disetujui">Disetujui / Dalam Kawasan</option>
            <option value="selesai">Selesai</option>
            <option value="ditolak">Ditolak</option>
            <option value="dibatalkan">Dibatalkan</option>
          </select>
        </div>
      </div>

      {memuat ? (
        <div className="rounded-xl border bg-white py-16 text-center text-sm text-slate-400 shadow-sm animate-pulse">
          Memuat riwayat...
        </div>
      ) : (
        <div className="rounded-xl border bg-white shadow-sm overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-slate-50">
                <th className="px-4 py-3 text-left text-xs font-medium text-slate-500">Nama</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-slate-500">Asal Instansi</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-slate-500">Tujuan Kunjungan</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-slate-500">Tanggal Kunjungan</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-slate-500">Status</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    Belum ada riwayat yang cocok dengan filter.
                  </td>
                </tr>
              ) : (
                filtered.map((it) => {
                  const status = labelStatus(it.statusAkses);
                  return (
                    <tr
                      key={it.id}
                      onClick={() => setDipilih(it)}
                      className="border-b last:border-0 cursor-pointer transition-colors hover:bg-slate-50"
                    >
                      <td className="px-4 py-3 font-medium text-slate-800">
                        {it.name}
                        {it.kodeKunjungan && (
                          <div className="text-[11px] font-mono text-slate-400">{it.kodeKunjungan}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-500">{it.asalInstansi}</td>
                      <td className="px-4 py-3 text-slate-500 max-w-[220px] truncate">{it.tujuanKunjungan}</td>
                      <td className="px-4 py-3 text-slate-500 text-xs">{formatTanggal(it.tanggalKunjungan)}</td>
                      <td className="px-4 py-3">
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${status.cls}`}>
                          {status.teks}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right text-xs text-blue-600">Detail →</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-xs text-slate-400 text-center">
        Menampilkan {filtered.length} dari {items.length} baris
      </p>

      {dipilih && <ModalDetail item={dipilih} onClose={() => setDipilih(null)} />}
    </div>
  );
}
