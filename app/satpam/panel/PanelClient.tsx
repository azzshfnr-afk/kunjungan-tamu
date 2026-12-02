"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ShieldCheck, ShieldX, DoorOpen, RefreshCw, Loader2, Clock } from "lucide-react";
import { LABEL_GATE, type GateLokasi } from "../VerifikasiGate";

interface Pending {
  id: number;
  tamuId: number;
  anggotaRombonganId: number | null;
  jenis: "ketua" | "anggota";
  pesertaNama: string;
  gate: GateLokasi;
  cocok: boolean;
  skor: number | null;
  ambang: number | null;
  namaTamu: string;
  identitasNama: string | null;
  createdAt: string;
  statusAkses: string;
  statusPeserta: string;
  asalInstansi: string | null;
  gedungTujuan: string | null;
  karyawanDituju: string | null;
}

const LABEL_STATUS: Record<string, string> = {
  MENUNGGU_PERSETUJUAN: "Menunggu persetujuan",
  DISETUJUI: "Disetujui (belum masuk)",
  DI_KAWASAN: "Di kawasan",
  DI_AREA_GEDUNG: "Di area gedung",
  DI_LOBBY: "Di lobby",
  BERTEMU_KARYAWAN: "Bertemu karyawan",
  SELESAI: "Selesai (check-out)",
  DITOLAK: "Ditolak",
  DIBATALKAN: "Dibatalkan",
};

const GATE_OPSI: GateLokasi[] = [
  "GATE_UTAMA",
  "GATE_AREA",
  "GATE_LOBBY",
  "CHECK_IN",
  "CHECK_OUT",
];

function jam(iso: string) {
  return new Date(iso).toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  });
}

export default function PanelClient({ namaPetugas }: { namaPetugas: string | null }) {
  const [gate, setGate] = useState<GateLokasi | "SEMUA">("GATE_UTAMA");
  const [daftar, setDaftar] = useState<Pending[]>([]);
  const [memuat, setMemuat] = useState(true);
  const [prosesId, setProsesId] = useState<number | null>(null);
  const [pesan, setPesan] = useState<{ teks: string; ok: boolean } | null>(null);
  const gateRef = useRef(gate);
  gateRef.current = gate;

  const muat = useCallback(async () => {
    try {
      const g = gateRef.current;
      const url = g === "SEMUA" ? "/api/gate/pending" : `/api/gate/pending?gate=${g}`;
      const res = await fetch(url);
      const body = await res.json();
      if (body?.ok) setDaftar(body.data as Pending[]);
    } catch {
      /* diamkan — polling berikutnya mencoba lagi */
    } finally {
      setMemuat(false);
    }
  }, []);

  useEffect(() => {
    setMemuat(true);
    muat();
    const t = setInterval(muat, 2500);
    return () => clearInterval(t);
  }, [muat, gate]);

  const proses = async (id: number, aksi: "BERI" | "TOLAK") => {
    setProsesId(id);
    setPesan(null);
    try {
      const res = await fetch("/api/gate/grant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pendingId: id, aksi }),
      });
      const body = await res.json();
      setPesan({ teks: body?.message || (res.ok ? "Berhasil." : "Gagal."), ok: res.ok });
      await muat();
    } catch {
      setPesan({ teks: "Gagal menghubungi server.", ok: false });
    } finally {
      setProsesId(null);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-4xl">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-800">Panel Petugas Gate</h1>
            <p className="text-sm text-slate-500">
              Verifikasi masuk dari kiosk tamu
              {namaPetugas ? <> · petugas: <span className="font-semibold">{namaPetugas}</span></> : null}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label className="text-xs font-semibold text-slate-500">Gate dijaga</label>
            <select
              value={gate}
              onChange={(e) => setGate(e.target.value as GateLokasi | "SEMUA")}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-200"
            >
              <option value="SEMUA">Semua Gate</option>
              {GATE_OPSI.map((g) => (
                <option key={g} value={g}>
                  {LABEL_GATE[g]}
                </option>
              ))}
            </select>
            <button
              onClick={muat}
              className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Segarkan
            </button>
          </div>
        </div>

        {pesan && (
          <div
            className={`mb-4 rounded-xl border px-4 py-3 text-sm ${
              pesan.ok
                ? "border-green-200 bg-green-50 text-green-700"
                : "border-red-200 bg-red-50 text-red-700"
            }`}
          >
            {pesan.teks}
          </div>
        )}

        {memuat ? (
          <div className="rounded-xl border bg-white py-16 text-center text-sm text-slate-400 shadow-sm">
            Memuat antrean verifikasi...
          </div>
        ) : daftar.length === 0 ? (
          <div className="rounded-xl border bg-white py-16 text-center text-sm text-slate-400 shadow-sm">
            Belum ada tamu yang menunggu di gate ini.
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {daftar.map((p) => (
              <div key={p.id} className="rounded-xl border bg-white p-4 shadow-sm">
                <div className="mb-2 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-800">{p.pesertaNama}</p>
                    <p className="truncate text-xs text-slate-500">
                      <span className={`mr-1 rounded px-1.5 py-0.5 text-[10px] font-semibold ${p.jenis === "anggota" ? "bg-violet-100 text-violet-700" : "bg-slate-100 text-slate-600"}`}>
                        {p.jenis === "anggota" ? "Anggota" : "Tamu utama"}
                      </span>
                      {p.jenis === "anggota" ? `Rombongan: ${p.namaTamu}` : p.asalInstansi || "-"}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      Progres: {LABEL_STATUS[p.statusPeserta] ?? p.statusPeserta}
                    </p>
                  </div>
                  {p.cocok ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-green-100 px-2 py-0.5 text-[11px] font-semibold text-green-700">
                      <ShieldCheck className="h-3 w-3" /> Cocok
                    </span>
                  ) : (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-700">
                      <ShieldX className="h-3 w-3" /> Tidak cocok
                    </span>
                  )}
                </div>

                <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400">
                  <span>🚪 <span className="font-medium text-slate-600">{LABEL_GATE[p.gate]}</span></span>
                  <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" /> {jam(p.createdAt)}</span>
                  {typeof p.skor === "number" && (
                    <span>Skor <span className="font-medium text-slate-600">{p.skor.toFixed(3)}</span>
                      {typeof p.ambang === "number" ? ` / ${p.ambang.toFixed(2)}` : ""}</span>
                  )}
                </div>
                <p className="mb-3 text-xs text-slate-500">
                  Tujuan: <span className="font-medium text-slate-700">{p.karyawanDituju || "-"}</span>
                  {p.gedungTujuan ? ` · ${p.gedungTujuan}` : ""}
                </p>

                <div className="flex gap-2">
                  <button
                    onClick={() => proses(p.id, "BERI")}
                    disabled={!p.cocok || prosesId === p.id}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-green-600 py-2 text-sm font-semibold text-white hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {prosesId === p.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <DoorOpen className="h-4 w-4" />}
                    Beri Akses
                  </button>
                  <button
                    onClick={() => proses(p.id, "TOLAK")}
                    disabled={prosesId === p.id}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                  >
                    Tolak
                  </button>
                </div>
                {!p.cocok && (
                  <p className="mt-2 text-[11px] text-slate-400">
                    Wajah tidak cocok — minta tamu verifikasi ulang di kiosk sebelum diberi akses.
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
