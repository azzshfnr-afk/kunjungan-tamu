"use client";

import { useEffect, useState } from "react";
import { Loader2, Clock, ShieldX } from "lucide-react";
import { labelStatusTamu } from "@/lib/label-status";
import type { SubPosisi } from "@/lib/gate-transisi";

type Baris = {
    id: number;
    waktu: string;
    aksi: string;
    modeGate: string | null;
    gedung: string | null;
    statusLama: string | null;
    statusBaru: string | null;
    subPosisiLama: string | null;
    subPosisiBaru: string | null;
    petugasId: string | null;
    skorWajah: number | null;
    catatan: string | null;
    anggotaId: number | null;
    anggotaNama: string | null;
};

const LABEL_AKSI: Record<string, string> = {
    CHECKIN_UTAMA: "Check-in Gate Utama",
    CHECKOUT_UTAMA: "Check-out Gate Utama",
    CHECKIN_AREA: "Check-in Area",
    CHECKOUT_AREA: "Check-out Area",
    CHECKIN_LOBBY: "Check-in Lobby",
    CHECKOUT_LOBBY: "Check-out Lobby",
    SCAN_DITOLAK: "Scan ditolak",
    PERUBAHAN_ADMIN: "Perubahan oleh admin",
};

function formatWaktu(iso: string): string {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "-";
    return d.toLocaleString("id-ID", {
        day: "2-digit", month: "short", year: "numeric",
        hour: "2-digit", minute: "2-digit",
        timeZone: "Asia/Jakarta",
    });
}

/**
 * Section "Riwayat Gate" untuk modal detail tamu — dipakai di dashboard admin
 * departemen dan super admin. Mengambil dari GET /api/tamu/[id]/riwayat-gate.
 */
export default function RiwayatGateSection({ tamuId }: { tamuId: number | string | null | undefined }) {
    const [data, setData] = useState<Baris[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [memuat, setMemuat] = useState(false);

    useEffect(() => {
        if (!tamuId) { setData(null); return; }
        let batal = false;
        setMemuat(true);
        setError(null);
        fetch(`/api/tamu/${tamuId}/riwayat-gate`)
            .then(async (r) => {
                const j = await r.json().catch(() => ({}));
                if (batal) return;
                if (r.ok && j?.ok) setData(j.data as Baris[]);
                else setError(String(j?.message ?? "Gagal memuat riwayat."));
            })
            .catch(() => { if (!batal) setError("Gagal memuat riwayat."); })
            .finally(() => { if (!batal) setMemuat(false); });
        return () => { batal = true; };
    }, [tamuId]);

    return (
        <div className="space-y-2">
            <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-slate-500" />
                <h3 className="text-sm font-semibold text-slate-800">Riwayat Gate</h3>
            </div>
            {memuat && (
                <div className="flex items-center gap-2 text-xs text-slate-500">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Memuat…
                </div>
            )}
            {error && <p className="text-xs text-red-600">{error}</p>}
            {!memuat && !error && data && data.length === 0 && (
                <p className="text-xs text-slate-400">Belum ada aktivitas gate untuk tamu ini.</p>
            )}
            {!memuat && data && data.length > 0 && (
                <ol className="relative space-y-3 border-l border-slate-200 pl-4">
                    {data.map((b) => {
                        const ditolak = b.aksi === "SCAN_DITOLAK";
                        const labelAksi = LABEL_AKSI[b.aksi] ?? b.aksi;
                        const labelStatus = b.statusBaru
                            ? labelStatusTamu(b.statusBaru, b.subPosisiBaru as SubPosisi | null, b.gedung)
                            : null;
                        return (
                            <li key={b.id} className="relative">
                                <span
                                    className={`absolute -left-[22px] mt-1 flex h-3.5 w-3.5 items-center justify-center rounded-full border-2 ${
                                        ditolak ? "border-red-400 bg-red-100" : "border-emerald-400 bg-emerald-100"
                                    }`}
                                >
                                    {ditolak && <ShieldX className="h-2 w-2 text-red-600" />}
                                </span>
                                <div className="text-[11px] text-slate-500" suppressHydrationWarning>{formatWaktu(b.waktu)}</div>
                                <div className="text-sm font-semibold text-slate-800">
                                    {labelAksi}
                                    {b.gedung ? <span className="ml-1 text-slate-500 font-normal">· {b.gedung}</span> : null}
                                    {b.anggotaNama && (
                                        <span className="ml-1 text-[11px] font-medium text-blue-600">({b.anggotaNama})</span>
                                    )}
                                </div>
                                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                                    {b.modeGate && <span>Mode: {b.modeGate}</span>}
                                    {b.petugasId && <span>Petugas: {b.petugasId}</span>}
                                    {b.skorWajah != null && <span>Skor wajah: {b.skorWajah.toFixed(3)}</span>}
                                </div>
                                {labelStatus && (
                                    <div className="mt-1">
                                        <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ${labelStatus.kelas}`}>
                                            → {labelStatus.teks}
                                        </span>
                                    </div>
                                )}
                                {ditolak && b.catatan && (
                                    <p className="mt-1 text-[11px] text-red-600">{b.catatan}</p>
                                )}
                            </li>
                        );
                    })}
                </ol>
            )}
        </div>
    );
}
