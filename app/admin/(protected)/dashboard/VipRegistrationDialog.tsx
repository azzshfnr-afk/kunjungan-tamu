"use client";

import { useEffect, useState } from "react";
import { Crown } from "lucide-react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

type Departemen = { nama: string; gedung: string };

/**
 * Form pendaftaran Tamu VIP untuk admin departemen / super admin.
 *
 * VIP didaftarkan oleh pengundang (admin) ATAU petugas keamanan — bukan form
 * publik. Form HANYA: asal instansi, no. telp perwakilan, waktu kunjungan,
 * tujuan kunjungan, jumlah tamu, departemen dituju. TANPA nama lengkap, KTP,
 * selfie, biometrik, QR/tiket. Nomor kartu NFC opsional di sisi admin —
 * biasanya diberikan petugas keamanan di hari-H.
 */
export default function VipRegistrationDialog({ onSaved }: { onSaved?: () => void }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [daftarDept, setDaftarDept] = useState<Departemen[]>([]);

  const [asalInstansi, setAsalInstansi] = useState("");
  const [noTelp, setNoTelp] = useState("");
  const [departemen, setDepartemen] = useState("");
  const [waktuKunjungan, setWaktuKunjungan] = useState("");
  const [tujuanKunjungan, setTujuanKunjungan] = useState("");
  const [jumlahTamu, setJumlahTamu] = useState<number>(0);
  const [nfcId, setNfcId] = useState("");

  useEffect(() => {
    if (!open) return;
    fetch("/api/departemen")
      .then((r) => r.json())
      .then((d) => { if (d?.ok && Array.isArray(d.data)) setDaftarDept(d.data); })
      .catch(() => {});
  }, [open]);

  const reset = () => {
    setAsalInstansi(""); setNoTelp(""); setDepartemen("");
    setWaktuKunjungan(""); setTujuanKunjungan(""); setJumlahTamu(0); setNfcId("");
  };

  const simpan = async () => {
    if (!asalInstansi || !departemen || !tujuanKunjungan) {
      alert("Harap lengkapi instansi, departemen dituju, dan tujuan kunjungan.");
      return;
    }
    try {
      setLoading(true);
      const res = await fetch("/api/satpam/tamu-vip", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          asalInstansi,
          noTelp,
          departemen,
          waktuKunjungan: waktuKunjungan || null,
          tujuanKunjungan,
          jumlahTamu,
          nfcId: nfcId || null,
        }),
      });
      const data = await res.json();
      if (res.ok && data?.ok) {
        reset();
        setOpen(false);
        onSaved?.();
      } else {
        alert("Gagal menyimpan VIP: " + (data?.message || "cek konsol"));
      }
    } catch {
      alert("Error jaringan saat menyimpan VIP.");
    } finally {
      setLoading(false);
    }
  };

  const labelCls = "text-xs font-semibold text-slate-600";
  const inputCls = "w-full px-3 py-2 border rounded-lg text-sm bg-white text-slate-900";

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="h-9 bg-amber-500 hover:bg-amber-600 text-white text-sm">
          <Crown className="mr-2 h-4 w-4" /> Daftar Tamu VIP
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-amber-700">
            <Crown className="h-5 w-5" /> Registrasi Tamu VIP
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-3 py-2">
          <div className="space-y-1">
            <label className={labelCls}>Asal Instansi / Perusahaan</label>
            <input className={inputCls} placeholder="Nama instansi asal…"
              value={asalInstansi} onChange={(e) => setAsalInstansi(e.target.value)} />
          </div>
          <div className="space-y-1">
            <label className={labelCls}>No. Telp Perwakilan</label>
            <input className={inputCls} placeholder="Contoh: 081234567xxx"
              value={noTelp} onChange={(e) => setNoTelp(e.target.value)} />
          </div>
          <div className="space-y-1">
            <label className={labelCls}>Departemen Dituju</label>
            <select className={inputCls} value={departemen} onChange={(e) => setDepartemen(e.target.value)}>
              <option value="">— Pilih departemen —</option>
              {daftarDept.map((d) => <option key={d.nama} value={d.nama}>{d.nama}</option>)}
            </select>
          </div>
          <div className="space-y-1">
            <label className={labelCls}>Waktu Kunjungan</label>
            <input type="datetime-local" className={inputCls}
              value={waktuKunjungan} onChange={(e) => setWaktuKunjungan(e.target.value)} />
          </div>
          <div className="space-y-1">
            <label className={labelCls}>Tujuan Kunjungan</label>
            <textarea className={inputCls} rows={2} placeholder="Detail tujuan kunjungan…"
              value={tujuanKunjungan} onChange={(e) => setTujuanKunjungan(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className={labelCls}>Jumlah Tamu (pengikut)</label>
              <input type="number" min={0} className={inputCls} placeholder="0"
                value={jumlahTamu}
                onChange={(e) => setJumlahTamu(Math.max(0, parseInt(e.target.value) || 0))} />
            </div>
            <div className="space-y-1">
              <label className={labelCls}>No. Kartu NFC <span className="text-slate-400">(opsional)</span></label>
              <input className={inputCls} placeholder="Diisi petugas di hari-H"
                value={nfcId} onChange={(e) => setNfcId(e.target.value)} />
            </div>
          </div>
          <p className="text-[11px] text-slate-400">
            Tamu VIP tanpa KTP/biometrik/tiket. Akses masuk memakai kartu NFC yang diberikan petugas keamanan.
          </p>
        </div>

        <DialogFooter>
          <Button className="bg-amber-600 hover:bg-amber-700 text-white w-full"
            disabled={loading} onClick={simpan}>
            {loading ? "Menyimpan…" : "Simpan Tamu VIP"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
