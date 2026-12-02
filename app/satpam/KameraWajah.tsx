"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, RotateCcw } from "lucide-react";

interface Props {
  /** Dipanggil saat satpam menekan "Ambil Foto" dengan file hasil tangkapan. */
  onCapture: (file: File) => void;
  /** Nonaktifkan tombol ambil saat verifikasi sedang berjalan. */
  disabled?: boolean;
}

/**
 * Ambil foto wajah lewat kamera perangkat (getUserMedia + canvas).
 *
 * Membuka stream-nya sendiri dan WAJIB dirender hanya setelah QR scanner
 * di-unmount, supaya tidak berebut device kamera (lihat alur Step 3 satpam).
 * Semua track dihentikan saat komponen dilepas.
 */
export default function KameraWajah({ onCapture, disabled }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [siap, setSiap] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    let dibatalkan = false;

    async function mulai() {
      setError(null);
      setSiap(false);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false,
        });
        if (dibatalkan) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setSiap(true);
      } catch (e: any) {
        setError(
          e?.name === "NotAllowedError"
            ? "Izin kamera ditolak. Aktifkan izin kamera di browser."
            : "Tidak dapat mengakses kamera. Pastikan perangkat punya kamera dan tidak dipakai aplikasi lain."
        );
      }
    }

    mulai();

    return () => {
      dibatalkan = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, []);

  const ambilFoto = () => {
    const video = videoRef.current;
    if (!video || !siap) return;
    const w = video.videoWidth || 640;
    const h = video.videoHeight || 480;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, w, h);
    setPreview(canvas.toDataURL("image/jpeg", 0.9));
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        onCapture(new File([blob], `wajah-${Date.now()}.jpg`, { type: "image/jpeg" }));
      },
      "image/jpeg",
      0.9
    );
  };

  const ulang = () => setPreview(null);

  if (error) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-center text-sm text-red-600">
        {error}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="relative aspect-video overflow-hidden rounded-xl border-2 border-slate-700 bg-gray-900 shadow-inner">
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="Foto wajah" className="h-full w-full -scale-x-100 object-cover" />
        ) : (
          <video ref={videoRef} playsInline muted className="h-full w-full -scale-x-100 object-cover" />
        )}
        {!siap && !preview && (
          <div className="absolute inset-0 flex items-center justify-center text-xs text-white/70">
            Menyiapkan kamera...
          </div>
        )}
      </div>

      {preview ? (
        <button
          type="button"
          onClick={ulang}
          disabled={disabled}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          <RotateCcw className="h-4 w-4" /> Ambil Ulang
        </button>
      ) : (
        <button
          type="button"
          onClick={ambilFoto}
          disabled={!siap || disabled}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Camera className="h-4 w-4" /> Ambil Foto Wajah
        </button>
      )}
    </div>
  );
}
