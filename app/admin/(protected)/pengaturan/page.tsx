"use client";

import { useCallback, useEffect, useState } from "react";
import { Building2, UserCog, Settings, Plus, Trash2, RefreshCw } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

type Departemen = { id: number; nama: string; gedung: string; aktif: boolean; _count?: { admin: number } };
type AdminAkun = {
  id: number; username: string; nama: string; email: string | null;
  role: string; aktif: boolean; departemenId: number | null;
  departemen: { id: number; nama: string } | null;
};
type Konfig = { id: number; kunci: string; nilai: string };
type Karyawan = {
  id: number; nama: string; jabatan: string | null; aktif: boolean;
  departemenId: number | null; departemen: { id: number; nama: string } | null;
};

async function jsonFetch(url: string, init?: RequestInit) {
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.message || "Gagal memproses permintaan.");
  return data;
}

export default function PengaturanPage() {
  const [departemen, setDepartemen] = useState<Departemen[]>([]);
  const [akun, setAkun] = useState<AdminAkun[]>([]);
  const [konfig, setKonfig] = useState<Konfig[]>([]);
  const [karyawan, setKaryawan] = useState<Karyawan[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  // form tambah karyawan
  const [kyNama, setKyNama] = useState("");
  const [kyJabatan, setKyJabatan] = useState("");
  const [kyDep, setKyDep] = useState<string>("");

  // form tambah departemen
  const [depNama, setDepNama] = useState("");
  const [depGedung, setDepGedung] = useState("");
  // form tambah akun
  const [akUser, setAkUser] = useState("");
  const [akNama, setAkNama] = useState("");
  const [akRole, setAkRole] = useState("ADMIN");
  const [akDep, setAkDep] = useState<string>("");

  const muat = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const [d, a, k, ky] = await Promise.all([
        jsonFetch("/api/admin/departemen"),
        jsonFetch("/api/admin/akun"),
        jsonFetch("/api/admin/konfigurasi"),
        jsonFetch("/api/admin/karyawan"),
      ]);
      setDepartemen(d.data ?? []);
      setAkun(a.data ?? []);
      setKonfig(k.data ?? []);
      setKaryawan(ky.data ?? []);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Gagal memuat data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { muat(); }, [muat]);

  const tambahDepartemen = async () => {
    if (!depNama.trim() || !depGedung.trim()) return alert("Nama & gedung wajib diisi.");
    try {
      await jsonFetch("/api/admin/departemen", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nama: depNama, gedung: depGedung }),
      });
      setDepNama(""); setDepGedung(""); await muat();
    } catch (e) { alert(e instanceof Error ? e.message : "Gagal."); }
  };

  const ubahDepartemen = async (id: number, data: Record<string, unknown>) => {
    try { await jsonFetch(`/api/admin/departemen/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) }); await muat(); }
    catch (e) { alert(e instanceof Error ? e.message : "Gagal."); }
  };
  const hapusDepartemen = async (id: number, nama: string) => {
    if (!confirm(`Hapus departemen "${nama}"? Admin yang tertaut akan kehilangan departemennya.`)) return;
    try { await jsonFetch(`/api/admin/departemen/${id}`, { method: "DELETE" }); await muat(); }
    catch (e) { alert(e instanceof Error ? e.message : "Gagal."); }
  };

  const tambahAkun = async () => {
    if (!akUser.trim() || !akNama.trim()) return alert("Username & nama wajib diisi.");
    try {
      await jsonFetch("/api/admin/akun", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: akUser, nama: akNama, role: akRole, departemenId: akRole === "SUPER_ADMIN" ? null : (akDep || null) }),
      });
      setAkUser(""); setAkNama(""); setAkRole("ADMIN"); setAkDep(""); await muat();
    } catch (e) { alert(e instanceof Error ? e.message : "Gagal."); }
  };
  const ubahAkun = async (id: number, data: Record<string, unknown>) => {
    try { await jsonFetch(`/api/admin/akun/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) }); await muat(); }
    catch (e) { alert(e instanceof Error ? e.message : "Gagal."); }
  };
  const hapusAkun = async (id: number, username: string) => {
    if (!confirm(`Hapus akun "${username}"?`)) return;
    try { await jsonFetch(`/api/admin/akun/${id}`, { method: "DELETE" }); await muat(); }
    catch (e) { alert(e instanceof Error ? e.message : "Gagal."); }
  };

  const simpanKonfig = async (kunci: string, nilaiLama: string) => {
    const nilai = prompt(`Nilai untuk "${kunci}":`, nilaiLama);
    if (nilai === null) return;
    try { await jsonFetch("/api/admin/konfigurasi", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kunci, nilai }) }); await muat(); }
    catch (e) { alert(e instanceof Error ? e.message : "Gagal."); }
  };
  const tambahKonfig = async () => {
    const kunci = prompt("Kunci konfigurasi baru:", "");
    if (!kunci) return;
    await simpanKonfig(kunci.trim(), "");
  };

  const tambahKaryawan = async () => {
    if (!kyNama.trim()) return alert("Nama karyawan wajib diisi.");
    try {
      await jsonFetch("/api/admin/karyawan", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nama: kyNama, jabatan: kyJabatan || null, departemenId: kyDep || null }),
      });
      setKyNama(""); setKyJabatan(""); setKyDep(""); await muat();
    } catch (e) { alert(e instanceof Error ? e.message : "Gagal."); }
  };
  const ubahKaryawan = async (id: number, data: Record<string, unknown>) => {
    try { await jsonFetch(`/api/admin/karyawan/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) }); await muat(); }
    catch (e) { alert(e instanceof Error ? e.message : "Gagal."); }
  };
  const hapusKaryawan = async (id: number, nama: string) => {
    if (!confirm(`Hapus karyawan "${nama}"?`)) return;
    try { await jsonFetch(`/api/admin/karyawan/${id}`, { method: "DELETE" }); await muat(); }
    catch (e) { alert(e instanceof Error ? e.message : "Gagal."); }
  };

  const th = "px-3 py-2 text-left text-xs font-medium text-slate-500";
  const td = "px-3 py-2 text-sm";

  return (
    <div className="flex flex-col gap-6 w-full">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-slate-100 p-3 text-slate-600"><Settings size={22} /></div>
          <div>
            <h1 className="text-2xl font-bold">Pengaturan Sistem</h1>
            <p className="text-sm text-muted-foreground">Kelola departemen, akun admin, dan konfigurasi (super admin)</p>
          </div>
        </div>
        <Button variant="outline" onClick={muat} disabled={loading} className="gap-2">
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Muat ulang
        </Button>
      </div>

      {err && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">⚠️ {err}</div>}

      {/* DEPARTEMEN */}
      <section className="rounded-xl border bg-white shadow-sm overflow-hidden">
        <div className="flex items-center gap-2 border-b px-4 py-3">
          <Building2 className="h-4 w-4 text-green-600" />
          <h2 className="font-semibold">Departemen ({departemen.length})</h2>
        </div>
        <div className="flex flex-wrap items-end gap-2 border-b bg-slate-50 p-3">
          <Input placeholder="Nama departemen" value={depNama} onChange={(e) => setDepNama(e.target.value)} className="h-9 w-56" />
          <Input placeholder="Gedung" value={depGedung} onChange={(e) => setDepGedung(e.target.value)} className="h-9 w-48" />
          <Button onClick={tambahDepartemen} className="h-9 gap-1.5 bg-green-600 hover:bg-green-700"><Plus className="h-4 w-4" /> Tambah</Button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead><tr className="border-b bg-slate-50"><th className={th}>Nama</th><th className={th}>Gedung</th><th className={th}>Admin</th><th className={th}>Status</th><th className={th}>Aksi</th></tr></thead>
            <tbody>
              {departemen.map((d) => (
                <tr key={d.id} className="border-b last:border-0">
                  <td className={`${td} font-medium`}>{d.nama}</td>
                  <td className={td}>{d.gedung}</td>
                  <td className={td}>{d._count?.admin ?? 0}</td>
                  <td className={td}>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${d.aktif ? "bg-green-100 text-green-700" : "bg-slate-100 text-slate-500"}`}>{d.aktif ? "Aktif" : "Nonaktif"}</span>
                  </td>
                  <td className={`${td} flex gap-1.5`}>
                    <button onClick={() => ubahDepartemen(d.id, { aktif: !d.aktif })} className="rounded border border-slate-200 px-2 py-1 text-xs hover:bg-slate-50">{d.aktif ? "Nonaktifkan" : "Aktifkan"}</button>
                    <button onClick={() => hapusDepartemen(d.id, d.nama)} className="rounded border border-red-200 px-2 py-1 text-xs text-red-600 hover:bg-red-50"><Trash2 className="h-3.5 w-3.5" /></button>
                  </td>
                </tr>
              ))}
              {departemen.length === 0 && !loading && <tr><td colSpan={5} className="px-3 py-6 text-center text-sm text-slate-400">Belum ada departemen.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      {/* AKUN ADMIN */}
      <section className="rounded-xl border bg-white shadow-sm overflow-hidden">
        <div className="flex items-center gap-2 border-b px-4 py-3">
          <UserCog className="h-4 w-4 text-blue-600" />
          <h2 className="font-semibold">Akun Admin ({akun.length})</h2>
        </div>
        <div className="flex flex-wrap items-end gap-2 border-b bg-slate-50 p-3">
          <Input placeholder="username (mis. admin.baru)" value={akUser} onChange={(e) => setAkUser(e.target.value)} className="h-9 w-48" />
          <Input placeholder="Nama lengkap" value={akNama} onChange={(e) => setAkNama(e.target.value)} className="h-9 w-48" />
          <select value={akRole} onChange={(e) => setAkRole(e.target.value)} className="h-9 rounded-md border border-slate-200 bg-white px-2 text-sm">
            <option value="ADMIN">ADMIN</option>
            <option value="SUPER_ADMIN">SUPER_ADMIN</option>
          </select>
          <select value={akDep} onChange={(e) => setAkDep(e.target.value)} disabled={akRole === "SUPER_ADMIN"} className="h-9 rounded-md border border-slate-200 bg-white px-2 text-sm disabled:opacity-50">
            <option value="">— departemen —</option>
            {departemen.map((d) => <option key={d.id} value={d.id}>{d.nama}</option>)}
          </select>
          <Button onClick={tambahAkun} className="h-9 gap-1.5 bg-blue-600 hover:bg-blue-700"><Plus className="h-4 w-4" /> Tambah</Button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead><tr className="border-b bg-slate-50"><th className={th}>Username</th><th className={th}>Nama</th><th className={th}>Role</th><th className={th}>Departemen</th><th className={th}>Status</th><th className={th}>Aksi</th></tr></thead>
            <tbody>
              {akun.map((a) => (
                <tr key={a.id} className="border-b last:border-0">
                  <td className={`${td} font-mono text-xs`}>{a.username}</td>
                  <td className={td}>{a.nama}</td>
                  <td className={td}><span className={`rounded-full px-2 py-0.5 text-xs font-medium ${a.role === "SUPER_ADMIN" ? "bg-amber-100 text-amber-700" : "bg-blue-100 text-blue-700"}`}>{a.role}</span></td>
                  <td className={td}>{a.departemen?.nama ?? "—"}</td>
                  <td className={td}><span className={`rounded-full px-2 py-0.5 text-xs font-medium ${a.aktif ? "bg-green-100 text-green-700" : "bg-slate-100 text-slate-500"}`}>{a.aktif ? "Aktif" : "Nonaktif"}</span></td>
                  <td className={`${td} flex gap-1.5`}>
                    <button onClick={() => ubahAkun(a.id, { aktif: !a.aktif })} className="rounded border border-slate-200 px-2 py-1 text-xs hover:bg-slate-50">{a.aktif ? "Nonaktifkan" : "Aktifkan"}</button>
                    <button onClick={() => hapusAkun(a.id, a.username)} className="rounded border border-red-200 px-2 py-1 text-xs text-red-600 hover:bg-red-50"><Trash2 className="h-3.5 w-3.5" /></button>
                  </td>
                </tr>
              ))}
              {akun.length === 0 && !loading && <tr><td colSpan={6} className="px-3 py-6 text-center text-sm text-slate-400">Belum ada akun.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      {/* KARYAWAN TUJUAN */}
      <section className="rounded-xl border bg-white shadow-sm overflow-hidden">
        <div className="flex items-center gap-2 border-b px-4 py-3">
          <UserCog className="h-4 w-4 text-emerald-600" />
          <h2 className="font-semibold">Karyawan Tujuan ({karyawan.length})</h2>
          <span className="text-[11px] text-slate-400">— sumber dropdown &quot;Karyawan Dituju&quot; di form registrasi</span>
        </div>
        <div className="flex flex-wrap items-end gap-2 border-b bg-slate-50 p-3">
          <Input placeholder="Nama karyawan" value={kyNama} onChange={(e) => setKyNama(e.target.value)} className="h-9 w-48" />
          <Input placeholder="Jabatan (opsional)" value={kyJabatan} onChange={(e) => setKyJabatan(e.target.value)} className="h-9 w-44" />
          <select value={kyDep} onChange={(e) => setKyDep(e.target.value)} className="h-9 rounded-md border border-slate-200 bg-white px-2 text-sm">
            <option value="">— departemen —</option>
            {departemen.map((d) => <option key={d.id} value={d.id}>{d.nama}</option>)}
          </select>
          <Button onClick={tambahKaryawan} className="h-9 gap-1.5 bg-emerald-600 hover:bg-emerald-700"><Plus className="h-4 w-4" /> Tambah</Button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead><tr className="border-b bg-slate-50"><th className={th}>Nama</th><th className={th}>Jabatan</th><th className={th}>Departemen</th><th className={th}>Status</th><th className={th}>Aksi</th></tr></thead>
            <tbody>
              {karyawan.map((ky) => (
                <tr key={ky.id} className="border-b last:border-0">
                  <td className={`${td} font-medium`}>{ky.nama}</td>
                  <td className={td}>{ky.jabatan ?? "—"}</td>
                  <td className={td}>{ky.departemen?.nama ?? "—"}</td>
                  <td className={td}><span className={`rounded-full px-2 py-0.5 text-xs font-medium ${ky.aktif ? "bg-green-100 text-green-700" : "bg-slate-100 text-slate-500"}`}>{ky.aktif ? "Aktif" : "Nonaktif"}</span></td>
                  <td className={`${td} flex gap-1.5`}>
                    <button onClick={() => ubahKaryawan(ky.id, { aktif: !ky.aktif })} className="rounded border border-slate-200 px-2 py-1 text-xs hover:bg-slate-50">{ky.aktif ? "Nonaktifkan" : "Aktifkan"}</button>
                    <button onClick={() => hapusKaryawan(ky.id, ky.nama)} className="rounded border border-red-200 px-2 py-1 text-xs text-red-600 hover:bg-red-50"><Trash2 className="h-3.5 w-3.5" /></button>
                  </td>
                </tr>
              ))}
              {karyawan.length === 0 && !loading && <tr><td colSpan={5} className="px-3 py-6 text-center text-sm text-slate-400">Belum ada karyawan. Form registrasi memakai input bebas sampai data diisi.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      {/* KONFIGURASI */}
      <section className="rounded-xl border bg-white shadow-sm overflow-hidden">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <div className="flex items-center gap-2"><Settings className="h-4 w-4 text-slate-600" /><h2 className="font-semibold">Konfigurasi ({konfig.length})</h2></div>
          <Button variant="outline" onClick={tambahKonfig} className="h-8 gap-1.5 text-xs"><Plus className="h-3.5 w-3.5" /> Tambah kunci</Button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead><tr className="border-b bg-slate-50"><th className={th}>Kunci</th><th className={th}>Nilai</th><th className={th}>Aksi</th></tr></thead>
            <tbody>
              {konfig.map((k) => (
                <tr key={k.id} className="border-b last:border-0">
                  <td className={`${td} font-mono text-xs`}>{k.kunci}</td>
                  <td className={`${td} max-w-md truncate`}>{k.nilai}</td>
                  <td className={td}><button onClick={() => simpanKonfig(k.kunci, k.nilai)} className="rounded border border-slate-200 px-2 py-1 text-xs hover:bg-slate-50">Ubah</button></td>
                </tr>
              ))}
              {konfig.length === 0 && !loading && <tr><td colSpan={3} className="px-3 py-6 text-center text-sm text-slate-400">Belum ada konfigurasi.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
