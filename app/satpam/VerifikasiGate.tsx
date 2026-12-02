"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { ShieldCheck, ShieldX, Loader2 } from "lucide-react";

const KameraWajah = dynamic(() => import("./KameraWajah"), { ssr: false });

export type GateLokasi =
  | "GATE_UTAMA"
  | "GATE_AREA"
  | "GATE_LOBBY"
  | "CHECK_IN"
  | "CHECK_OUT";

export const LABEL_GATE: Record<GateLokasi, string> = {
  GATE_UTAMA: "Gate Utama",
  GATE_AREA: "Gate Area Gedung",
  GATE_LOBBY: "Gate Lobby Gedung",
  CHECK_IN: "Check-in (Bertemu Karyawan)",
  CHECK_OUT: "Check-out",
};

interface HasilVerif {
  ok: boolean;
  message?: string;
  nama?: string;
  statusAkses?: string;
  skor?: number | null;
  ambang?: number | null;
  sarankanManual?: boolean;
}

interface Props {
  tiketToken: string | null;
  gateDefault: GateLokasi;
  gateOptions: GateLokasi[];
  namaTamu?: string | null;
  onSelesai: (hasil: HasilVerif & { gate: GateLokasi }) => void;
}

export default function VerifikasiGate({
  tiketToken,
  gateDefault,
  gateOptions,
  namaTamu,
  onSelesai,
}: Props) {
  const [gate, setGate] = useState<GateLokasi>(gateDefault);
  const [foto, setFoto] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [hasil, setHasil] = useState<HasilVerif | null>(null);
  const [manualMode, setManualMode] = useState(false);
  const [catatan, setCatatan] = useState("");

  const kirim = async (opts: { manual: boolean }) => {
    if (!tiketToken) {
      setHasil({ ok: false, message: "Tiket (QR) tidak terbaca. Ulangi scan QR tamu." });
      return;
    }
    if (!opts.manual && !foto) {
      setHasil({ ok: false, message: "Ambil foto wajah terlebih dahulu." });
      return;
    }
    if (opts.manual && catatan.trim().length < 5) {
      setHasil({ ok: false, message: "Alasan verifikasi manual wajib diisi (min. 5 karakter)." });
      return;
    }

    setLoading(true);
    try {
      const fd = new FormData();
      fd.append("gate", gate);
      fd.append("tiketToken", tiketToken);
      if (opts.manual) {
        fd.append("manual", "true");
        fd.append("catatan", catatan.trim());
      } else if (foto) {
        fd.append("wajah", foto);
      }

      const res = await fetch("/api/gate/verify", { method: "POST", body: fd });
      const body = (await res.json()) as HasilVerif;
      setHasil(body);

      if (body.ok) {
        setTimeout(() => onSelesai({ ...body, gate }), 1200);
      } else if (body.sarankanManual) {
        setManualMode(true);
      }
    } catch {
      setHasil({ ok: false, message: "Gagal menghubungi server verifikasi." });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      {gateOptions.length > 1 && (
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-600">Titik Gate</label>
          <select
            value={gate}
            onChange={(e) => setGate(e.target.value as GateLokasi)}
            disabled={loading}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          >
            {gateOptions.map((g) => (
              <option key={g} value={g}>
                {LABEL_GATE[g]}
              </option>
            ))}
          </select>
        </div>
      )}

      {namaTamu && (
        <p className="text-sm text-slate-600">
          Verifikasi wajah untuk <span className="font-semibold">{namaTamu}</span> di{" "}
          <span className="font-semibold">{LABEL_GATE[gate]}</span>.
        </p>
      )}

      {!manualMode && <KameraWajah onCapture={setFoto} disabled={loading} />}

      {hasil && (
        <div
          className={`rounded-xl border p-4 text-sm ${
            hasil.ok
              ? "border-green-200 bg-green-50 text-green-800"
              : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          <div className="flex items-center gap-2 font-semibold">
            {hasil.ok ? <ShieldCheck className="h-5 w-5" /> : <ShieldX className="h-5 w-5" />}
            {hasil.ok ? "Verifikasi Berhasil" : "Verifikasi Gagal"}
          </div>
          <p className="mt-1">{hasil.message}</p>
          {typeof hasil.skor === "number" && (
            <p className="mt-1 text-xs opacity-80">
              Skor: {hasil.skor.toFixed(4)}
              {typeof hasil.ambang === "number" ? ` · Ambang: ${hasil.ambang.toFixed(2)}` : ""}
            </p>
          )}
        </div>
      )}

      {!manualMode && !hasil?.ok && (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => kirim({ manual: false })}
            disabled={loading || !foto}
            className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-blue-600 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            Verifikasi Wajah
          </button>
          <button
            type="button"
            onClick={() => setManualMode(true)}
            disabled={loading}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
          >
            Verifikasi Manual
          </button>
        </div>
      )}

      {manualMode && !hasil?.ok && (
        <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-4">
          <p className="text-sm font-semibold text-amber-800">Verifikasi Manual (override)</p>
          <p className="text-xs text-amber-700">
            Petugas memeriksa KTP fisik tamu. Alasan wajib dicatat untuk audit.
          </p>
          <textarea
            value={catatan}
            onChange={(e) => setCatatan(e.target.value)}
            rows={2}
            placeholder="Contoh: Wajah tidak terbaca karena pencahayaan; identitas dicocokkan via KTP fisik."
            className="w-full rounded-lg border border-amber-300 bg-white p-2 text-sm text-slate-700 focus:outline-none focus:ring-1 focus:ring-amber-400"
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setManualMode(false)}
              disabled={loading}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
            >
              Kembali ke Kamera
            </button>
            <button
              type="button"
              onClick={() => kirim({ manual: true })}
              disabled={loading || catatan.trim().length < 5}
              className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-amber-600 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              Loloskan Manual
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
