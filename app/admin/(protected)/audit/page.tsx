"use client";

import { useCallback, useEffect, useState } from "react";
import { ScrollText, RefreshCw, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

type AuditRow = {
  id: number;
  waktu: string;
  jenis: string;
  keterangan: string;
  tamu: string;
  kode: string | null;
  departemen: string | null;
  peserta: string;
};

function fmtWaktu(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("id-ID", {
    day: "2-digit", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta",
  }) + " WIB";
}

export default function AuditPage() {
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [jenisList, setJenisList] = useState<string[]>([]);
  const [jenis, setJenis] = useState("");
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const muat = useCallback(async () => {
    setLoading(true); setErr(null);
    try {
      const params = new URLSearchParams();
      if (jenis) params.set("jenis", jenis);
      if (q.trim()) params.set("q", q.trim());
      const res = await fetch(`/api/admin/audit?${params.toString()}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message || "Gagal memuat audit.");
      setRows(data.data ?? []);
      // Pertahankan daftar jenis terlengkap (saat tanpa filter).
      if (!jenis && Array.isArray(data.jenisList)) setJenisList(data.jenisList);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Gagal memuat audit.");
    } finally {
      setLoading(false);
    }
  }, [jenis, q]);

  useEffect(() => { muat(); }, [muat]);

  const th = "px-3 py-2 text-left text-xs font-medium text-slate-500";
  const td = "px-3 py-2 text-sm align-top";

  return (
    <div className="flex flex-col gap-6 w-full">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-slate-100 p-3 text-slate-600"><ScrollText size={22} /></div>
          <div>
            <h1 className="text-2xl font-bold">Audit Log</h1>
            <p className="text-sm text-muted-foreground">Jejak intervensi & aktivitas gate (super admin)</p>
          </div>
        </div>
        <Button variant="outline" onClick={muat} disabled={loading} className="gap-2">
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Muat ulang
        </Button>
      </div>

      {err && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">⚠️ {err}</div>}

      <div className="rounded-xl border bg-white shadow-sm p-4 flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <label className="text-[11px] font-medium text-muted-foreground">Jenis</label>
          <select value={jenis} onChange={(e) => setJenis(e.target.value)} className="h-9 rounded-md border border-slate-200 bg-white px-2 text-sm">
            <option value="">Semua jenis</option>
            {jenisList.map((j) => <option key={j} value={j}>{j}</option>)}
          </select>
        </div>
        <div className="flex flex-col gap-1 flex-1 min-w-[200px]">
          <label className="text-[11px] font-medium text-muted-foreground">Cari keterangan</label>
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && muat()} placeholder="mis. OVERRIDE, nama petugas…" className="h-9 pl-9" />
          </div>
        </div>
        <Button onClick={muat} className="h-9">Terapkan</Button>
      </div>

      <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead><tr className="border-b bg-slate-50">
              <th className={th}>Waktu</th><th className={th}>Jenis</th><th className={th}>Tamu</th>
              <th className={th}>Departemen</th><th className={th}>Keterangan</th>
            </tr></thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={5} className="px-3 py-8 text-center text-slate-400 animate-pulse">Memuat…</td></tr>
              ) : rows.length > 0 ? rows.map((r) => (
                <tr key={r.id} className="border-b last:border-0">
                  <td className={`${td} whitespace-nowrap text-slate-500`}>{fmtWaktu(r.waktu)}</td>
                  <td className={td}><span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">{r.jenis}</span></td>
                  <td className={td}>{r.tamu}{r.kode ? <span className="block text-[11px] text-slate-400">{r.kode}</span> : null}</td>
                  <td className={td}>{r.departemen ?? "—"}</td>
                  <td className={`${td} max-w-xl`}>{r.keterangan}</td>
                </tr>
              )) : (
                <tr><td colSpan={5} className="px-3 py-8 text-center text-slate-400">Tidak ada entri audit.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
