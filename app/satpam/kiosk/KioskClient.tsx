"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { ShieldCheck, ShieldX, QrCode, Loader2, CheckCircle2 } from "lucide-react";
import { LABEL_GATE, type GateLokasi } from "../VerifikasiGate";

const Scanner = dynamic(
  () => import("@yudiel/react-qr-scanner").then((m) => m.Scanner),
  { ssr: false }
);
const KameraWajah = dynamic(() => import("../KameraWajah"), { ssr: false });

type Langkah = "scan" | "kamera" | "proses" | "hasil";

const GATE_VALID: GateLokasi[] = [
  "GATE_UTAMA",
  "GATE_AREA",
  "GATE_LOBBY",
  "CHECK_IN",
  "CHECK_OUT",
];

function bacaQr(result: unknown): string {
  if (typeof result === "string") return result.trim();
  if (Array.isArray(result) && result.length > 0) {
    const o = result[0] as any;
    return String(o?.rawValue || o?.text || "").trim();
  }
  if (result && typeof result === "object") {
    const o = result as any;
    return String(o.rawValue || o.text || "").trim();
  }
  return "";
}

export default function KioskClient() {
  const params = useSearchParams();
  const gateParam = (params.get("gate") || "GATE_UTAMA").toUpperCase();
  const gate: GateLokasi = (GATE_VALID as string[]).includes(gateParam)
    ? (gateParam as GateLokasi)
    : "GATE_UTAMA";

  const [langkah, setLangkah] = useState<Langkah>("scan");
  const [tiketToken, setTiketToken] = useState<string | null>(null);
  const [foto, setFoto] = useState<File | null>(null);
  const [hasil, setHasil] = useState<{ cocok: boolean; message: string; pendingId?: number; nama?: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [gerbangDibuka, setGerbangDibuka] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Polling status pending: begitu petugas menekan "Beri Akses", layar berubah.
  useEffect(() => {
    if (langkah !== "hasil" || !hasil?.cocok || !hasil.pendingId) return;
    const id = hasil.pendingId;
    pollRef.current = setInterval(async () => {
      try {
        const r = await fetch(`/api/gate/pending?id=${id}`);
        const b = await r.json();
        if (b?.ok && b.data?.status === "DISETUJUI") {
          setGerbangDibuka(true);
          if (pollRef.current) clearInterval(pollRef.current);
        }
      } catch {
        /* abaikan */
      }
    }, 2500);
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [langkah, hasil]);

  const reset = () => {
    setLangkah("scan");
    setTiketToken(null);
    setFoto(null);
    setHasil(null);
    setError(null);
    setGerbangDibuka(false);
    if (pollRef.current) clearInterval(pollRef.current);
  };

  const kirim = async (file: File) => {
    if (!tiketToken) return;
    setLangkah("proses");
    setError(null);
    try {
      const fd = new FormData();
      fd.append("gate", gate);
      fd.append("tiketToken", tiketToken);
      fd.append("wajah", file);
      const res = await fetch("/api/gate/verify-pending", { method: "POST", body: fd });
      const body = await res.json();
      // Hanya respons 200 yang membawa hasil pending (cocok true/false). Status
      // lain (jendela waktu, urutan gate salah, AI mati) ditampilkan sbg pesan.
      if (!res.ok) {
        setError(body?.message || "Verifikasi gagal.");
        setLangkah("hasil");
        return;
      }
      setHasil({ cocok: Boolean(body.cocok), message: body.message || "", pendingId: body.pendingId, nama: body.nama ?? null });
      setLangkah("hasil");
    } catch {
      setError("Tidak dapat menghubungi server.");
      setLangkah("hasil");
    }
  };

  return (
    <div className="min-h-screen bg-slate-900 text-white flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          <p className="text-xs uppercase tracking-widest text-slate-400">Verifikasi Mandiri Tamu</p>
          <h1 className="text-2xl font-bold">{LABEL_GATE[gate]}</h1>
          <p className="mt-1 text-sm text-slate-400">PT Pupuk Kujang Cikampek</p>
        </div>

        <div className="rounded-2xl bg-white p-5 text-slate-800 shadow-2xl">
          {langkah === "scan" && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                <QrCode className="h-4 w-4" /> Langkah 1 — Pindai QR Tiket Anda
              </div>
              <div className="overflow-hidden rounded-xl border-2 border-slate-200">
                <Scanner
                  onScan={(result) => {
                    const raw = bacaQr(result);
                    if (!raw) return;
                    setTiketToken(raw);
                    setLangkah("kamera");
                  }}
                  onError={() => setError("Tidak dapat membuka kamera QR.")}
                />
              </div>
              <p className="text-center text-xs text-slate-400">
                Arahkan QR pada email tiket Anda ke kamera.
              </p>
            </div>
          )}

          {langkah === "kamera" && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                <ShieldCheck className="h-4 w-4" /> Langkah 2 — Verifikasi Wajah
              </div>
              <KameraWajah onCapture={(f) => { setFoto(f); kirim(f); }} />
              <p className="text-center text-xs text-slate-400">
                Posisikan wajah di dalam bingkai, lalu tekan "Ambil Foto Wajah".
              </p>
            </div>
          )}

          {langkah === "proses" && (
            <div className="flex flex-col items-center gap-3 py-10 text-slate-600">
              <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
              <p className="text-sm">Memverifikasi wajah...</p>
            </div>
          )}

          {langkah === "hasil" && (
            <div className="space-y-5 py-4 text-center">
              {gerbangDibuka ? (
                <>
                  <CheckCircle2 className="mx-auto h-16 w-16 text-green-600" />
                  <div>
                    <p className="text-xl font-bold text-green-700">
                      {gate === "CHECK_OUT" ? "Terima kasih atas kunjungannya" : "Silakan Masuk"}
                    </p>
                    <p className="mt-1 text-sm text-slate-500">
                      {gate === "CHECK_OUT"
                        ? "Check-out berhasil. Hati-hati di jalan."
                        : "Petugas telah membuka gerbang."}
                    </p>
                  </div>
                </>
              ) : error ? (
                <>
                  <ShieldX className="mx-auto h-16 w-16 text-red-500" />
                  <div>
                    <p className="text-lg font-bold text-red-600">Tidak Dapat Diproses</p>
                    <p className="mt-1 text-sm text-slate-500">{error}</p>
                  </div>
                </>
              ) : hasil?.cocok ? (
                <>
                  <ShieldCheck className="mx-auto h-16 w-16 text-green-600" />
                  <div>
                    <p className="text-lg font-bold text-green-700">Wajah Terverifikasi</p>
                    {hasil?.nama && (
                      <p className="mt-0.5 text-base font-semibold text-slate-700">{hasil.nama}</p>
                    )}
                    <p className="mt-1 text-sm text-slate-500">
                      Menunggu petugas membuka gerbang. Mohon tunggu sebentar.
                    </p>
                  </div>
                  <Loader2 className="mx-auto h-5 w-5 animate-spin text-slate-400" />
                </>
              ) : (
                <>
                  <ShieldX className="mx-auto h-16 w-16 text-amber-500" />
                  <div>
                    <p className="text-lg font-bold text-amber-600">Wajah Tidak Cocok</p>
                    <p className="mt-1 text-sm text-slate-500">{hasil?.message}</p>
                  </div>
                </>
              )}

              {!gerbangDibuka && (
                <button
                  onClick={reset}
                  className="w-full rounded-lg bg-slate-800 py-2.5 text-sm font-semibold text-white hover:bg-slate-700"
                >
                  {hasil?.cocok ? "Verifikasi Tamu Lain" : "Ulangi"}
                </button>
              )}
              {gerbangDibuka && (
                <button
                  onClick={reset}
                  className="w-full rounded-lg bg-green-600 py-2.5 text-sm font-semibold text-white hover:bg-green-700"
                >
                  Selesai — Tamu Berikutnya
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
