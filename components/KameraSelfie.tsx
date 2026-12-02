"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, RefreshCw, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

type Props = {
    /** Dipanggil setiap kali foto berhasil diambil (blob JPEG dibungkus File). */
    onCapture: (file: File) => void;
    /** Nama berkas yang dihasilkan (mis. "selfie-utama"). */
    namaFile?: string;
};

/**
 * Pengambilan selfie LANGSUNG dari kamera depan — tanpa opsi pilih file/galeri.
 *
 * Elemen <video> SELALU dirender (tidak kondisional) agar videoRef sudah ada
 * ketika srcObject dipasang; pemutaran dilakukan pada event onLoadedMetadata.
 * Kotak preview memakai rasio tetap (potret 3:4) supaya tinggi tidak pernah 0
 * yang membuat video tampak hitam/gepeng.
 */
export default function KameraSelfie({ onCapture, namaFile = "selfie" }: Props) {
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const [aktif, setAktif] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [previewUrl, setPreviewUrl] = useState<string | null>(null);

    const hentikanStream = useCallback(() => {
        if (streamRef.current) {
            streamRef.current.getTracks().forEach((t) => t.stop());
            streamRef.current = null;
        }
        if (videoRef.current) videoRef.current.srcObject = null;
    }, []);

    const mulaiKamera = useCallback(async () => {
        setError(null);
        if (!navigator.mediaDevices?.getUserMedia) {
            setError("Perangkat/browser ini tidak mendukung akses kamera.");
            return;
        }
        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                video: { facingMode: "user" },
                audio: false,
            });
            streamRef.current = stream;
            setAktif(true);
            // Elemen <video> selalu ada; pasang stream. Pemutaran terjadi di
            // onLoadedMetadata (lihat JSX) agar frame sudah siap.
            if (videoRef.current) videoRef.current.srcObject = stream;
        } catch (e: unknown) {
            const nama = (e as { name?: string } | null)?.name ?? "";
            if (nama === "NotAllowedError" || nama === "SecurityError") {
                setError("Izin kamera ditolak.");
            } else if (nama === "NotReadableError") {
                setError("Kamera dipakai aplikasi lain.");
            } else if (nama === "NotFoundError" || nama === "OverconstrainedError") {
                setError("Kamera tidak ditemukan pada perangkat ini.");
            } else {
                setError("Tidak dapat mengakses kamera. Coba lagi.");
            }
            setAktif(false);
        }
    }, []);

    // Bersihkan stream & object URL saat unmount.
    useEffect(() => {
        return () => {
            hentikanStream();
            if (previewUrl) URL.revokeObjectURL(previewUrl);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const ambilFoto = useCallback(() => {
        const video = videoRef.current;
        if (!video || !video.videoWidth) return;
        const canvas = document.createElement("canvas");
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(
            (blob) => {
                if (!blob) return;
                const file = new File([blob], `${namaFile}-${Date.now()}.jpg`, { type: "image/jpeg" });
                if (previewUrl) URL.revokeObjectURL(previewUrl);
                setPreviewUrl(URL.createObjectURL(blob));
                hentikanStream();
                setAktif(false);
                onCapture(file);
            },
            "image/jpeg",
            0.92
        );
    }, [namaFile, onCapture, previewUrl, hentikanStream]);

    const ulangi = useCallback(() => {
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        setPreviewUrl(null);
        void mulaiKamera();
    }, [previewUrl, mulaiKamera]);

    // ── Tampilan ──
    if (error) {
        return (
            <div className="flex flex-col items-center gap-3 rounded-xl border-2 border-dashed border-red-300 bg-red-50/60 px-5 py-6 text-center">
                <AlertTriangle className="h-6 w-6 text-red-500" />
                <p className="text-xs font-medium text-red-600 max-w-xs">{error}</p>
                <Button
                    type="button"
                    onClick={() => void mulaiKamera()}
                    className="bg-red-600 hover:bg-red-700 text-white h-8 text-xs"
                >
                    <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Coba lagi
                </Button>
            </div>
        );
    }

    if (previewUrl) {
        return (
            <div className="flex flex-col items-center gap-3 rounded-xl border-2 border-green-300 bg-green-50/60 px-5 py-5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                    src={previewUrl}
                    alt="Hasil selfie"
                    className="h-40 w-40 rounded-full border-2 border-green-500 object-cover -scale-x-100"
                />
                <Button
                    type="button"
                    onClick={ulangi}
                    variant="outline"
                    className="h-8 text-xs border-green-500 text-green-700 hover:bg-green-100"
                >
                    <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Ulangi
                </Button>
            </div>
        );
    }

    return (
        <div className="flex flex-col items-center gap-3 rounded-xl border-2 border-dashed border-gray-300 bg-white px-5 py-5">
            {/* Kotak preview rasio tetap (potret 3:4) — <video> selalu dirender,
                hanya disembunyikan dengan overlay saat kamera belum dinyalakan,
                agar videoRef sudah tersedia saat srcObject dipasang. */}
            <div className="relative w-full max-w-[240px] aspect-[3/4] overflow-hidden rounded-lg bg-black">
                <video
                    ref={videoRef}
                    autoPlay
                    muted
                    playsInline
                    onLoadedMetadata={async () => {
                        try {
                            await videoRef.current?.play();
                        } catch {
                            /* autoplay bisa ditolak; kontrol tetap jalan */
                        }
                    }}
                    className="w-full h-full object-cover -scale-x-100"
                />
                {!aktif && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-gray-50 text-center">
                        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-green-100">
                            <Camera className="h-6 w-6 text-green-700" />
                        </div>
                        <p className="px-3 text-[11px] text-gray-500">
                            Ambil foto wajah langsung dari kamera untuk Face Enrollment.
                        </p>
                    </div>
                )}
            </div>

            {aktif ? (
                <Button
                    type="button"
                    onClick={ambilFoto}
                    className="bg-green-600 hover:bg-green-700 text-white h-9 text-sm"
                >
                    <Camera className="mr-1.5 h-4 w-4" /> Ambil Foto
                </Button>
            ) : (
                <Button
                    type="button"
                    onClick={() => void mulaiKamera()}
                    className="bg-green-600 hover:bg-green-700 text-white h-9 text-sm"
                >
                    <Camera className="mr-1.5 h-4 w-4" /> Nyalakan Kamera
                </Button>
            )}
        </div>
    );
}
