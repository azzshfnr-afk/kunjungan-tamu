"use client";

import { useState, useEffect, useCallback, useRef, Fragment } from "react";
import { Card, CardContent } from "@/components/ui/card";
import RiwayatGateSection from "@/components/RiwayatGateSection";
import {
  Users,
  Clock,
  CheckCircle2,
  Bell,
  X,
  Check,
  AlertTriangle,
  Sparkles,
  FileText,
} from "lucide-react";

type GuestType = "regular" | "vip";
type GuestStatus = "Diterima" | "Ditolak" | "Menunggu";

interface AnggotaRombongan {
  nama: string;
  email: string;
  noTelp: string;
}

type DetailNilaiKriteria =
  | number
  | { mentah?: number; ternormalisasi?: number; terbobot?: number };

interface EvaluasiDss {
  id: number;
  metode: string;
  skor: number;
  peringkat: number | null;
  rekomendasi: string;
  detailKriteria: Record<string, DetailNilaiKriteria> | null;
  keputusanKaryawan: string | null;
  diputuskanOleh: string | null;
  diputuskanPada: string | null;
  createdAt: string;
}

interface Guest {
  id: string;
  name: string;
  tujuanKunjungan: string;
  departemen: string;
  visitTime: string;
  tipeTamu: GuestType;
  phone: string;
  email: string;
  karyawan: string;
  status: GuestStatus;
  anggotaRombongan: AnggotaRombongan[];
  dss: EvaluasiDss | null;
  statusAkses: string;
  waktuCheckOut: string | null;
  suratTugasPath: string | null;
}

/** Status tamu yang masih "di dalam" sehingga boleh diperpanjang check-out-nya. */
const STATUS_BOLEH_PERPANJANG = [
  "DISETUJUI",
  "DI_KAWASAN",
  "DI_AREA_GEDUNG",
  "DI_LOBBY",
  "BERTEMU_KARYAWAN",
];

interface HistoryGuest extends Guest {
  processedAt: string;
}

interface Props {
  namaKaryawan: string | null;
  departemen: string | null;
}

function getInitials(name: string) {
  return name.split(" ").slice(0, 2).map((n) => n[0]).join("").toUpperCase();
}

function isToday(dateString: string | null | undefined) {
  if (!dateString) return false;
  const date = new Date(dateString);
  const today = new Date();
  const opts: Intl.DateTimeFormatOptions = {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  };
  return (
    date.toLocaleDateString("id-ID", opts) ===
    today.toLocaleDateString("id-ID", opts)
  );
}

function normalizeDept(s: string | null | undefined) {
  return (s ?? "").trim().toLowerCase();
}

function formatJam(date: Date) {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

function mapStatusDariAkses(statusAkses: string | null | undefined): GuestStatus {
  if (statusAkses === "DISETUJUI" || statusAkses === "DI_KAWASAN" ||
      statusAkses === "DI_AREA_GEDUNG" || statusAkses === "DI_LOBBY" ||
      statusAkses === "BERTEMU_KARYAWAN" || statusAkses === "SELESAI") {
    return "Diterima";
  }
  if (statusAkses === "DITOLAK" || statusAkses === "DIBATALKAN") return "Ditolak";
  return "Menunggu";
}

function RekomendasiBadge({ dss }: { dss: EvaluasiDss | null }) {
  if (!dss) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">
        <Sparkles className="h-3 w-3" />
        Menilai...
      </span>
    );
  }
  // Nilai resmi dari AI service: DISARANKAN | PERTIMBANGKAN | TIDAK_DISARANKAN.
  const r = dss.rekomendasi.toUpperCase();
  const { warna, lampu, teks } = (() => {
    if (r === "DISARANKAN") return { warna: "bg-green-100 text-green-700 border-green-200", lampu: "bg-green-500", teks: "Disarankan" };
    if (r === "TIDAK_DISARANKAN") return { warna: "bg-red-100 text-red-700 border-red-200", lampu: "bg-red-500", teks: "Tidak disarankan" };
    if (r === "PERTIMBANGKAN") return { warna: "bg-amber-100 text-amber-700 border-amber-200", lampu: "bg-amber-500", teks: "Pertimbangkan" };
    return { warna: "bg-slate-100 text-slate-600 border-slate-200", lampu: "bg-slate-400", teks: dss.rekomendasi };
  })();
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium ${warna}`}>
      <span className={`h-2 w-2 rounded-full ${lampu}`} />
      DSS: {teks} · {dss.skor.toFixed(2)}
    </span>
  );
}

function DetailDss({ dss }: { dss: EvaluasiDss }) {
  const kriteria = dss.detailKriteria ?? {};
  const entri = Object.entries(kriteria);
  return (
    <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
      <div className="mb-2 flex items-center justify-between">
        <span className="font-semibold text-slate-600">Rekomendasi {dss.metode}</span>
        <span className="text-slate-400">
          Skor {dss.skor.toFixed(3)}
          {dss.peringkat != null ? ` · Peringkat ${dss.peringkat}` : ""}
        </span>
      </div>
      {entri.length > 0 && (
        <div className="grid grid-cols-2 gap-1.5">
          {entri.map(([k, v]) => {
            const nilai = typeof v === "number" ? v : (v?.mentah ?? NaN);
            return (
              <div key={k} className="flex justify-between rounded bg-white px-2 py-1">
                <span className="capitalize text-slate-500">{k.replace(/_/g, " ")}</span>
                <span className="font-medium text-slate-700">
                  {Number.isFinite(nilai) ? (Number.isInteger(nilai) ? String(nilai) : Number(nilai).toFixed(2)) : "–"}
                </span>
              </div>
            );
          })}
        </div>
      )}
      <p className="mt-2 text-[11px] italic text-slate-400">
        Rekomendasi sistem — keputusan akhir tetap pada Anda.
      </p>
    </div>
  );
}

function NotifBanner({ guest, onClose }: { guest: Guest; onClose: () => void }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-green-200 border-l-4 border-l-green-500 bg-green-50 px-4 py-3 mb-6">
      <Bell className="mt-0.5 h-4 w-4 text-green-700 shrink-0" />
      <div className="flex-1 text-sm">
        <p className="font-medium text-green-700 mb-0.5">Tamu baru menunggu persetujuan!</p>
        <p className="text-green-600">
          <span className="font-semibold">{guest.name}</span> — {guest.tujuanKunjungan} | Pukul {guest.visitTime}
        </p>
      </div>
      <button onClick={onClose} className="text-blue-400 hover:text-blue-600 transition-colors">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

function RombonganList({ anggota }: { anggota: AnggotaRombongan[] }) {
  return (
    <div className="grid gap-1.5 sm:grid-cols-2">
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
  );
}

function ModalTolak({
  guest,
  onBatal,
  onKonfirmasi,
  loading,
}: {
  guest: Guest;
  onBatal: () => void;
  onKonfirmasi: (alasan: string) => void;
  loading: boolean;
}) {
  const [alasan, setAlasan] = useState("");
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
        <div className="flex items-start gap-3">
          <div className="rounded-full bg-red-100 p-2">
            <AlertTriangle className="h-5 w-5 text-red-600" />
          </div>
          <div className="flex-1">
            <h3 className="text-base font-semibold text-slate-800">Tolak kunjungan?</h3>
            <p className="mt-1 text-sm text-slate-500">
              Keputusan ini akan dicatat permanen dan tamu akan menerima email penolakan.
            </p>
          </div>
        </div>

        <div className="mt-4 rounded-lg bg-slate-50 p-3 text-sm">
          <p className="font-medium text-slate-700">{guest.name}</p>
          <p className="text-slate-500">{guest.tujuanKunjungan} — pukul {guest.visitTime}</p>
        </div>

        <label className="mt-4 block text-xs font-medium text-slate-500">
          Alasan penolakan <span className="text-red-500">*wajib</span> — akan ikut dikirim ke tamu
        </label>
        <textarea
          value={alasan}
          onChange={(e) => setAlasan(e.target.value)}
          rows={3}
          className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-red-200"
          placeholder="Contoh: Jadwal bertabrakan dengan agenda internal."
        />
        {alasan.trim().length > 0 && alasan.trim().length < 10 && (
          <p className="mt-1 text-[11px] text-red-500">Minimal 10 karakter.</p>
        )}

        <div className="mt-4 flex justify-end gap-2">
          <button
            onClick={onBatal}
            disabled={loading}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
          >
            Batal
          </button>
          <button
            onClick={() => onKonfirmasi(alasan.trim())}
            disabled={loading || alasan.trim().length < 10}
            className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? "Memproses..." : "Tolak Kunjungan"}
          </button>
        </div>
      </div>
    </div>
  );
}

function GuestCard({
  guest,
  onAccept,
  onRejectClick,
  onNilaiDss,
  loading,
  dssLoading,
}: {
  guest: Guest;
  onAccept: (id: string) => void;
  onRejectClick: (id: string) => void;
  onNilaiDss: (id: string) => void;
  loading: string | null;
  dssLoading: string | null;
}) {
  const [expanded, setExpanded] = useState(false);
  const [showDss, setShowDss] = useState(false);
  const isVip = guest.tipeTamu === "vip";
  const isProcessing = loading === guest.id;
  const isScoring = dssLoading === guest.id;
  const hasRombongan = guest.anggotaRombongan.length > 0;

  return (
    <Card className="border shadow-sm hover:shadow-md transition-shadow">
      <CardContent className="p-4">
        <div className="flex items-start justify-between mb-3">
          <div className={`flex h-10 w-10 items-center justify-center rounded-full text-sm font-semibold ${isVip ? "bg-amber-100 text-amber-800" : "bg-blue-100 text-blue-800"}`}>
            {getInitials(guest.name)}
          </div>
          <div className="flex items-center gap-1.5">
            {hasRombongan && (
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">
                👥 +{guest.anggotaRombongan.length}
              </span>
            )}
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${isVip ? "bg-amber-100 text-amber-700 border border-amber-200" : "bg-blue-100 text-blue-700 border border-blue-200"}`}>
              {isVip ? "★ VIP" : "Reguler"}
            </span>
          </div>
        </div>

        <p className="font-semibold text-slate-800 mb-1">{guest.name}</p>
        <p className="text-sm text-slate-500 mb-2 leading-relaxed">{guest.tujuanKunjungan}</p>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400 mb-3">
          <span>📍 <span className="text-slate-600 font-medium">{guest.departemen}</span></span>
          <span>🕐 <span className="text-slate-600 font-medium">{guest.visitTime}</span></span>
          <span>👤 <span className="text-slate-600 font-medium">{guest.karyawan}</span></span>
        </div>

        <div className="mb-3 flex items-center justify-between">
          <RekomendasiBadge dss={guest.dss} />
          <button
            onClick={() => {
              if (!guest.dss) {
                onNilaiDss(guest.id);
              } else {
                setShowDss((v) => !v);
              }
            }}
            disabled={isScoring}
            className="text-[11px] font-medium text-blue-600 hover:underline disabled:opacity-50"
          >
            {isScoring
              ? "Menilai..."
              : guest.dss
              ? (showDss ? "Sembunyikan detail" : "Lihat detail")
              : "Nilai sekarang"}
          </button>
        </div>
        {guest.dss && showDss && <DetailDss dss={guest.dss} />}
        {showDss && (
            <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
                <RiwayatGateSection tamuId={guest.id} />
            </div>
        )}

        {guest.suratTugasPath && (
          <a
            href={`/api/berkas/${guest.suratTugasPath}`}
            target="_blank"
            rel="noopener noreferrer"
            className="mb-3 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
          >
            <FileText className="h-3.5 w-3.5" />
            Lihat Surat Tugas
          </a>
        )}

        {hasRombongan && (
          <div className="mb-3">
            <button
              onClick={() => setExpanded((v) => !v)}
              className="flex w-full items-center justify-between rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 transition-colors"
            >
              <span>Anggota Rombongan ({guest.anggotaRombongan.length} orang)</span>
              <span className="text-slate-400 text-[10px]">{expanded ? "▲" : "▼"}</span>
            </button>
            {expanded && (
              <div className="mt-2">
                <RombonganList anggota={guest.anggotaRombongan} />
              </div>
            )}
          </div>
        )}

        <div className="flex gap-2">
          <button
            onClick={() => onAccept(guest.id)}
            disabled={isProcessing}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-green-50 border border-green-200 py-2 text-sm font-medium text-green-700 hover:bg-green-100 active:scale-95 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isProcessing
              ? <span className="h-3.5 w-3.5 rounded-full border-2 border-green-400 border-t-transparent animate-spin" />
              : <Check className="h-3.5 w-3.5" />}
            Setujui
          </button>
          <button
            onClick={() => onRejectClick(guest.id)}
            disabled={isProcessing}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-red-50 border border-red-200 py-2 text-sm font-medium text-red-700 hover:bg-red-100 active:scale-95 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isProcessing
              ? <span className="h-3.5 w-3.5 rounded-full border-2 border-red-400 border-t-transparent animate-spin" />
              : <X className="h-3.5 w-3.5" />}
            Tolak
          </button>
        </div>
      </CardContent>
    </Card>
  );
}

/** ISO → "YYYY-MM-DDTHH:mm" dalam jam-dinding WIB untuk input datetime-local. */
function wibDatetimeLocal(iso: string | null): string {
  const d = iso ? new Date(iso) : new Date();
  const base = Number.isNaN(d.getTime()) ? new Date() : d;
  const p = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(base);
  const get = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

function formatWibSingkat(iso: string | null): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  });
}

function ModalPerpanjang({
  guest,
  onBatal,
  onKonfirmasi,
  loading,
}: {
  guest: HistoryGuest;
  onBatal: () => void;
  onKonfirmasi: (tanggal: string, jam: string) => void;
  loading: boolean;
}) {
  const [nilai, setNilai] = useState(() => wibDatetimeLocal(guest.waktuCheckOut));
  const [tgl, jam] = nilai.split("T");
  const valid = Boolean(tgl && jam);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
        <h3 className="text-base font-semibold text-slate-800">Perpanjang waktu check-out</h3>
        <p className="mt-1 text-sm text-slate-500">
          Tiket QR tamu tetap sama — hanya batas waktunya yang diperpanjang. Tamu akan menerima
          email pemberitahuan.
        </p>

        <div className="mt-4 rounded-lg bg-slate-50 p-3 text-sm">
          <p className="font-medium text-slate-700">{guest.name}</p>
          <p className="text-slate-500">
            Batas check-out sekarang: {formatWibSingkat(guest.waktuCheckOut)} WIB
          </p>
        </div>

        <label className="mt-4 block text-xs font-medium text-slate-500">
          Batas check-out baru (WIB)
        </label>
        <input
          type="datetime-local"
          value={nilai}
          onChange={(e) => setNilai(e.target.value)}
          className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-200"
        />

        <div className="mt-4 flex justify-end gap-2">
          <button
            onClick={onBatal}
            disabled={loading}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
          >
            Batal
          </button>
          <button
            onClick={() => onKonfirmasi(tgl, jam)}
            disabled={loading || !valid}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? "Menyimpan..." : "Perpanjang"}
          </button>
        </div>
      </div>
    </div>
  );
}

function HistoryTable({
  history,
  onPerpanjang,
  onKirimUlang,
  kirimUlangId,
}: {
  history: HistoryGuest[];
  onPerpanjang: (guest: HistoryGuest) => void;
  onKirimUlang: (guest: HistoryGuest) => void;
  kirimUlangId: string | null;
}) {
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  return (
    <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b bg-slate-50">
            <th className="px-4 py-3 text-left text-xs font-medium text-slate-500">Nama Tamu</th>
            <th className="px-4 py-3 text-left text-xs font-medium text-slate-500">Keperluan</th>
            <th className="px-4 py-3 text-left text-xs font-medium text-slate-500">Jam</th>
            <th className="px-4 py-3 text-left text-xs font-medium text-slate-500">Diproses</th>
            <th className="px-4 py-3 text-left text-xs font-medium text-slate-500">DSS</th>
            <th className="px-4 py-3 text-left text-xs font-medium text-slate-500">Status</th>
            <th className="px-4 py-3 text-left text-xs font-medium text-slate-500">Aksi</th>
            <th className="w-8" />
          </tr>
        </thead>
        <tbody>
          {history.length === 0 ? (
            <tr>
              <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                Belum ada riwayat tamu hari ini.
              </td>
            </tr>
          ) : (
            history.map((h) => {
              const hasRombongan = h.anggotaRombongan && h.anggotaRombongan.length > 0;
              const rowKey = `${h.id}-${h.processedAt}`;
              const isExpanded = expandedKey === rowKey;
              return (
                <Fragment key={rowKey}>
                  <tr
                    onClick={() => hasRombongan && setExpandedKey(isExpanded ? null : rowKey)}
                    className={`border-b last:border-0 transition-colors hover:bg-slate-50 ${hasRombongan ? "cursor-pointer" : ""}`}
                  >
                    <td className="px-4 py-3 font-medium text-slate-800">
                      <div className="flex items-center gap-1.5">
                        {h.name}
                        {hasRombongan && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                            👥 +{h.anggotaRombongan.length}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-500 max-w-[200px] truncate">{h.tujuanKunjungan}</td>
                    <td className="px-4 py-3 text-slate-500">{h.visitTime}</td>
                    <td className="px-4 py-3 text-slate-500">{h.processedAt}</td>
                    <td className="px-4 py-3">
                      <RekomendasiBadge dss={h.dss} />
                    </td>
                    <td className="px-4 py-3">
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${h.status === "Diterima" ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"}`}>
                        {h.status}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {(h.status === "Diterima" || h.suratTugasPath) ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {h.suratTugasPath && (
                            <a
                              href={`/api/berkas/${h.suratTugasPath}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100"
                            >
                              <FileText className="h-3.5 w-3.5" /> Surat Tugas
                            </a>
                          )}
                          {h.status === "Diterima" && STATUS_BOLEH_PERPANJANG.includes(h.statusAkses) && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                onPerpanjang(h);
                              }}
                              className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-100"
                            >
                              Perpanjang
                            </button>
                          )}
                          {h.status === "Diterima" && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                onKirimUlang(h);
                              }}
                              disabled={kirimUlangId === h.id}
                              className="rounded-lg border border-green-200 bg-green-50 px-2.5 py-1 text-xs font-medium text-green-700 hover:bg-green-100 disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                              {kirimUlangId === h.id ? "Mengirim…" : "Kirim lagi"}
                            </button>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-slate-300">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center text-slate-400 text-xs">
                      {hasRombongan && (isExpanded ? "▲" : "▶")}
                    </td>
                  </tr>
                  {hasRombongan && isExpanded && (
                    <tr key={`${rowKey}-expand`} className="border-b border-dashed border-slate-200 bg-slate-50/80">
                      <td colSpan={8} className="px-6 py-3">
                        <div className="flex items-center gap-2 mb-2.5">
                          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                            👥 Anggota Rombongan ({h.anggotaRombongan.length} orang)
                          </span>
                        </div>
                        <RombonganList anggota={h.anggotaRombongan} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}

export default function DashboardClient({ namaKaryawan, departemen }: Props) {
  const [waitingGuests, setWaitingGuests] = useState<Guest[]>([]);
  const [history, setHistory] = useState<HistoryGuest[]>([]);
  const [notifVisible, setNotifVisible] = useState(false);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [dssLoadingId, setDssLoadingId] = useState<string | null>(null);
  const [isFetching, setIsFetching] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tolakFor, setTolakFor] = useState<Guest | null>(null);
  const [perpanjangFor, setPerpanjangFor] = useState<HistoryGuest | null>(null);
  const [loadingPerpanjang, setLoadingPerpanjang] = useState(false);
  // ID tamu yang tiketnya sedang dikirim ulang (untuk state tombol "Kirim lagi").
  const [kirimUlangId, setKirimUlangId] = useState<string | null>(null);
  // ID tamu yang sedang dinilai DSS — cegah POST ganda bila fetchTamu
  // terpicu berbarengan (interval + re-fetch) sebelum rekaman tersimpan.
  const dssInflight = useRef<Set<number>>(new Set());

  // Filter "Room per Karyawan": daftar karyawan aktif departemen ini +
  // karyawan tujuan terpilih. "" = Semua karyawan (tampilan penuh). Ini murni
  // filter/visibilitas dashboard admin departemen — tidak mengubah scoping
  // departemen maupun membuat login/role per karyawan.
  const [karyawanList, setKaryawanList] = useState<{ id: number; nama: string }[]>([]);
  const [karyawanTerpilih, setKaryawanTerpilih] = useState<string>("");

  const bentukGuest = (t: any): Guest => ({
    id: String(t.id),
    name: t.name || t.namaTamu || "-",
    tujuanKunjungan: t.tujuanKunjungan || t.instansi || "-",
    departemen: t.departemen || "-",
    visitTime: t.visitTime || "-",
    tipeTamu: t.tipeTamu === "vip" ? "vip" : "regular",
    phone: t.phone || "-",
    email: t.email || "",
    karyawan: t.karyawan || t.karyawanDituju || "-",
    status: mapStatusDariAkses(t.statusAkses),
    anggotaRombongan: t.anggotaRombongan || [],
    dss: t.evaluasiDss ?? null,
    statusAkses: t.statusAkses ?? "",
    waktuCheckOut: t.waktuCheckOut ?? null,
    suratTugasPath: t.suratTugasPath ?? null,
  });

  const fetchTamu = useCallback(async () => {
    try {
      setError(null);
      const res = await fetch("/api/tamu");
      if (!res.ok) throw new Error("Gagal mengambil data tamu.");
      const data: any[] = await res.json();

      const deptSaya = normalizeDept(departemen);
      const waiting: Guest[] = [];
      const processed: HistoryGuest[] = [];

      data.forEach((t) => {
        const hariIni = isToday(t.tanggalKunjungan) || isToday(t.visitDate);
        if (!hariIni) return;
        if (deptSaya && normalizeDept(t.departemen) !== deptSaya) return;

        const guest = bentukGuest(t);
        const statusAkses = t.statusAkses;

        if (statusAkses === "MENUNGGU_PERSETUJUAN") {
          waiting.push(guest);
        } else if (
          statusAkses === "DISETUJUI" ||
          statusAkses === "DITOLAK" ||
          statusAkses === "DIBATALKAN" ||
          statusAkses === "SELESAI" ||
          statusAkses === "DI_KAWASAN" ||
          statusAkses === "DI_AREA_GEDUNG" ||
          statusAkses === "DI_LOBBY" ||
          statusAkses === "BERTEMU_KARYAWAN"
        ) {
          const waktuProses = t.evaluasiDss?.diputuskanPada
            ? new Date(t.evaluasiDss.diputuskanPada)
            : t.checkout
            ? new Date(t.checkout)
            : new Date();
          processed.push({ ...guest, processedAt: formatJam(waktuProses) });
        }
      });

      setWaitingGuests(waiting);
      setHistory(processed);
      if (waiting.length > 0) setNotifVisible(true);

      // Auto-nilai DSS untuk tamu tunggu yang BELUM pernah dinilai.
      // POST /api/dss/evaluate sudah menyimpan rekaman; GET /api/tamu
      // berikutnya akan membawa evaluasiDss terbaru sehingga POST tidak
      // terulang untuk tamu yang sama.
      const perluNilai = waiting
        .filter((g) => !g.dss)
        .map((g) => Number(g.id))
        .filter((id) => !dssInflight.current.has(id));
      if (perluNilai.length > 0) {
        perluNilai.forEach((id) => dssInflight.current.add(id));
        fetch("/api/dss/evaluate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ idTamuDaftar: perluNilai }),
        })
          .then((r) => (r.ok ? fetchTamu() : null))
          .catch(() => {})
          .finally(() => {
            perluNilai.forEach((id) => dssInflight.current.delete(id));
          });
      }
    } catch (err: any) {
      setError(err.message || "Terjadi kesalahan.");
    } finally {
      setIsFetching(false);
    }
  }, [departemen]);

  useEffect(() => {
    fetchTamu();
    const interval = setInterval(fetchTamu, 30_000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [departemen]);

  // Ambil daftar karyawan AKTIF departemen ini untuk dropdown filter.
  useEffect(() => {
    if (!departemen) { setKaryawanList([]); return; }
    let batal = false;
    fetch(`/api/karyawan?departemen=${encodeURIComponent(departemen)}`)
      .then((r) => r.json())
      .then((d) => {
        if (batal) return;
        if (d?.ok && Array.isArray(d.data)) {
          setKaryawanList(d.data.map((k: any) => ({ id: k.id, nama: k.nama })));
        }
      })
      .catch(() => {});
    return () => { batal = true; };
  }, [departemen]);

  // Reset pilihan bila departemen berganti.
  useEffect(() => { setKaryawanTerpilih(""); }, [departemen]);

  const handleNilaiDss = async (id: string) => {
    setDssLoadingId(id);
    try {
      const res = await fetch("/api/dss/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idTamu: Number(id) }),
      });
      if (!res.ok) throw new Error("Gagal menilai kunjungan.");
      await fetchTamu();
    } catch (err: any) {
      alert(err.message || "Gagal menghubungi layanan DSS.");
    } finally {
      setDssLoadingId(null);
    }
  };

  const kirimKeputusan = async (
    id: string,
    aksi: "SETUJUI" | "TOLAK",
    alasan: string
  ) => {
    setLoadingId(id);
    try {
      const res = await fetch("/api/tamu", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idTamu: Number(id), aksi, alasan: alasan || null }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body?.message || "Gagal memperbarui status.");
      }
      await fetchTamu();
    } catch (err: any) {
      alert(err.message || "Terjadi kesalahan saat memproses tamu.");
    } finally {
      setLoadingId(null);
      setTolakFor(null);
    }
  };

  const kirimPerpanjang = async (id: string, tanggalCheckOut: string, jamCheckOut: string) => {
    setLoadingPerpanjang(true);
    try {
      const res = await fetch("/api/tamu", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idTamu: Number(id), aksi: "PERPANJANG", tanggalCheckOut, jamCheckOut }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.message || "Gagal memperpanjang waktu check-out.");
      await fetchTamu();
      setPerpanjangFor(null);
    } catch (err: any) {
      alert(err.message || "Terjadi kesalahan saat memperpanjang.");
    } finally {
      setLoadingPerpanjang(false);
    }
  };

  // Kirim ulang tiket (QR) ke email tiap peserta kunjungan. Memakai endpoint
  // yang sama dengan halaman cek-kunjungan — tiap peserta menerima token sendiri.
  const kirimUlangTiket = async (guest: HistoryGuest) => {
    if (!guest.email) {
      alert("Tamu ini tidak memiliki email untuk dikirimi tiket.");
      return;
    }
    setKirimUlangId(guest.id);
    try {
      const res = await fetch("/api/tamu/kirim-ulang", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: guest.email }),
      });
      const body = await res.json().catch(() => ({}));
      alert(body?.message || (res.ok ? "Tiket sedang dikirim ulang." : "Gagal mengirim ulang tiket."));
    } catch {
      alert("Terjadi kesalahan saat mengirim ulang tiket.");
    } finally {
      setKirimUlangId(null);
    }
  };

  // Hitung jumlah kunjungan hari ini per karyawan tujuan (badge angka).
  const jumlahPerKaryawan = (() => {
    const peta = new Map<string, number>();
    [...waitingGuests, ...history].forEach((g) => {
      const n = normalizeDept(g.karyawan);
      if (!n || n === "-") return;
      peta.set(n, (peta.get(n) ?? 0) + 1);
    });
    return peta;
  })();

  // Filter "room": bila seorang karyawan dipilih, tampilkan hanya tamu yang
  // karyawan tujuannya = karyawan itu. "" = Semua karyawan (penuh).
  const cocokKaryawan = (g: Guest) =>
    !karyawanTerpilih || normalizeDept(g.karyawan) === normalizeDept(karyawanTerpilih);
  const waitingTampil = waitingGuests.filter(cocokKaryawan);
  const historyTampil = history.filter(cocokKaryawan);

  const totalHari = waitingTampil.length + historyTampil.length;
  const diterima = historyTampil.filter((h) => h.status === "Diterima").length;
  const menunggu = waitingTampil.length;

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-800">Ringkasan Aktivitas</h2>
          <p className="text-sm text-slate-500">
            {departemen ? (
              <>
                Menampilkan kunjungan hari ini untuk departemen{" "}
                <span className="font-semibold text-slate-700">{departemen}</span>
                {namaKaryawan ? <> · admin: <span className="font-semibold text-slate-700">{namaKaryawan}</span></> : null}.
              </>
            ) : (
              <span className="text-amber-700">
                Akun Anda belum ditautkan ke departemen manapun. Hubungi administrator sistem.
              </span>
            )}
          </p>
        </div>

        {departemen && karyawanList.length > 0 && (
          <div className="flex flex-col gap-1">
            <label htmlFor="filter-karyawan" className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Karyawan Tujuan (Room)
            </label>
            <select
              id="filter-karyawan"
              value={karyawanTerpilih}
              onChange={(e) => setKaryawanTerpilih(e.target.value)}
              className="min-w-[240px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">Semua karyawan ({waitingGuests.length + history.length})</option>
              {karyawanList.map((k) => {
                const jml = jumlahPerKaryawan.get(normalizeDept(k.nama)) ?? 0;
                return (
                  <option key={k.id} value={k.nama}>
                    {k.nama} ({jml})
                  </option>
                );
              })}
            </select>
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
          ⚠️ {error}{" "}
          <button onClick={fetchTamu} className="underline font-medium ml-1">Coba lagi</button>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        <Card className="border-none shadow-md">
          <CardContent className="flex items-center justify-between p-5">
            <div>
              <p className="text-sm text-slate-500 mb-1">Total Tamu Hari Ini</p>
              <p className="text-3xl font-bold text-slate-800">{isFetching ? "..." : totalHari}</p>
            </div>
            <div className="rounded-full bg-blue-100 p-2.5"><Users className="h-5 w-5 text-blue-500" /></div>
          </CardContent>
        </Card>
        <Card className="border-none shadow-md">
          <CardContent className="flex items-center justify-between p-5">
            <div>
              <p className="text-sm text-slate-500 mb-1">Menunggu Persetujuan</p>
              <p className="text-3xl font-bold text-slate-800">{isFetching ? "..." : menunggu}</p>
            </div>
            <div className="rounded-full bg-orange-100 p-2.5"><Clock className="h-5 w-5 text-orange-500" /></div>
          </CardContent>
        </Card>
        <Card className="border-none shadow-md">
          <CardContent className="flex items-center justify-between p-5">
            <div>
              <p className="text-sm text-slate-500 mb-1">Disetujui</p>
              <p className="text-3xl font-bold text-slate-800">{isFetching ? "..." : diterima}</p>
            </div>
            <div className="rounded-full bg-green-100 p-2.5"><CheckCircle2 className="h-5 w-5 text-green-500" /></div>
          </CardContent>
        </Card>
      </div>

      {notifVisible && waitingGuests.length > 0 && (
        <NotifBanner guest={waitingGuests[0]} onClose={() => setNotifVisible(false)} />
      )}

      {isFetching ? (
        <div className="rounded-xl border bg-white py-16 text-center text-sm text-slate-400 shadow-sm animate-pulse">
          Memuat data tamu...
        </div>
      ) : (
        <>
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-semibold text-slate-700">Tamu Menunggu Persetujuan</h3>
              {menunggu > 0 && (
                <span className="rounded-full bg-orange-100 px-3 py-0.5 text-xs font-medium text-orange-600">
                  {menunggu} menunggu
                </span>
              )}
            </div>
            {waitingTampil.length === 0 ? (
              <div className="rounded-xl border bg-white py-10 text-center text-sm text-slate-400 shadow-sm">
                {karyawanTerpilih
                  ? `Tidak ada tamu menunggu untuk ${karyawanTerpilih}.`
                  : "Tidak ada tamu yang menunggu persetujuan saat ini."}
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {waitingTampil.map((guest) => (
                  <GuestCard
                    key={guest.id}
                    guest={guest}
                    onAccept={(id) => kirimKeputusan(id, "SETUJUI", "")}
                    onRejectClick={(id) => {
                      const g = waitingGuests.find((x) => x.id === id);
                      if (g) setTolakFor(g);
                    }}
                    onNilaiDss={handleNilaiDss}
                    loading={loadingId}
                    dssLoading={dssLoadingId}
                  />
                ))}
              </div>
            )}
          </div>

          <div>
            <h3 className="text-base font-semibold text-slate-700 mb-3">Riwayat Tamu Hari Ini</h3>
            <HistoryTable
              history={historyTampil}
              onPerpanjang={(g) => setPerpanjangFor(g)}
              onKirimUlang={kirimUlangTiket}
              kirimUlangId={kirimUlangId}
            />
          </div>
        </>
      )}

      {perpanjangFor && (
        <ModalPerpanjang
          guest={perpanjangFor}
          loading={loadingPerpanjang}
          onBatal={() => setPerpanjangFor(null)}
          onKonfirmasi={(tgl, jam) => kirimPerpanjang(perpanjangFor.id, tgl, jam)}
        />
      )}

      {tolakFor && (
        <ModalTolak
          guest={tolakFor}
          loading={loadingId === tolakFor.id}
          onBatal={() => setTolakFor(null)}
          onKonfirmasi={(alasan) => kirimKeputusan(tolakFor.id, "TOLAK", alasan)}
        />
      )}
    </div>
  );
}
