"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  ArrowRight,
  ExternalLink,
  Info,
  User,
  MessageCircle,
  X,
  Send,
  Shield,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { Navbar } from "@/components/Navbar";

const SAPAAN_AWAL =
  "Selamat datang! Saya asisten informasi kunjungan PT Pupuk Kujang. Ada yang bisa saya bantu seputar proses registrasi, jenis kunjungan, atau alur kedatangan?";

/** Kunci penyimpanan sesi chat di browser tamu (lanjutan percakapan antar-refresh). */
const KUNCI_SESI = "asistenSesiId";

/**
 * Buang blok "Sumber:" yang ditempel server di akhir jawaban. Blok itu memuat
 * kode/judul chunk (detail backend) dan tidak perlu ditampilkan ke tamu di
 * chatbot. Selalu berada di paling akhir teks, jadi aman dipotong dari sana.
 */
function bersihkanJawaban(teks: string): string {
  return teks.replace(/\s*\n+\s*Sumber\s*:[\s\S]*$/i, "").trimEnd();
}

interface ChatMessage {
  from: "bot" | "user";
  text: string;
}

export default function Home() {
  const [chatOpen, setChatOpen] = useState(false);
  // Modal konfirmasi alur VIP di beranda (bukan redirect).
  const [vipModalOpen, setVipModalOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([
    { from: "bot", text: SAPAAN_AWAL },
  ]);
  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [sesiId, setSesiId] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  // Pulihkan id sesi dari percakapan sebelumnya (bila ada) — konteks berlanjut
  // di server; riwayat tidak dimuat ulang agar sapaan awal tetap tampil.
  useEffect(() => {
    try {
      const tersimpan = localStorage.getItem(KUNCI_SESI);
      if (tersimpan) setSesiId(tersimpan);
    } catch {
      /* localStorage bisa diblokir di mode privat — abaikan. */
    }
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages, chatLoading]);

  // Kirim pertanyaan ke asisten RAG+LLM yang sudah ada. Hanya TEKS jawaban yang
  // ditampilkan; judul/skor/topik chunk tidak pernah dikirim server ke klien.
  const sendChat = async () => {
    const msg = chatInput.trim();
    if (!msg || chatLoading) return;
    setChatMessages((prev) => [...prev, { from: "user", text: msg }]);
    setChatInput("");
    setChatLoading(true);
    try {
      const res = await fetch("/api/assistant/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pertanyaan: msg, sesiId: sesiId ?? "" }),
      });
      const data = await res.json().catch(() => ({} as Record<string, unknown>));

      const idBaru = typeof data?.sesiId === "string" ? data.sesiId : null;
      if (idBaru && idBaru !== sesiId) {
        setSesiId(idBaru);
        try {
          localStorage.setItem(KUNCI_SESI, idBaru);
        } catch {
          /* abaikan bila storage diblokir */
        }
      }

      // Pesan penolakan/kuota/error pun sudah disusun server (sopan) — tampilkan
      // apa adanya; `message` dipakai untuk 400/429 yang tak membawa `jawaban`.
      const teks =
        (typeof data?.jawaban === "string" && bersihkanJawaban(data.jawaban)) ||
        (typeof data?.message === "string" && data.message) ||
        "Maaf, terjadi kendala sesaat. Silakan coba lagi.";
      setChatMessages((prev) => [...prev, { from: "bot", text: teks }]);
    } catch {
      setChatMessages((prev) => [
        ...prev,
        { from: "bot", text: "Maaf, tidak dapat menghubungi layanan asisten. Periksa koneksi lalu coba lagi." },
      ]);
    } finally {
      setChatLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col font-sans">
      <Navbar halamanAktif="beranda" />

      <main className="flex-1 flex flex-col">
        <section className="relative flex-1 flex items-center min-h-[calc(100vh-64px)]">
          <Image
            src="/kujang.jpg"
            alt="Karyawan PT Pupuk Kujang di area pabrik"
            fill
            priority
            className="object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-black/75 via-black/55 to-black/30" />
          <div className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-black/60 to-transparent" />

          {/* Admin button */}
          <div className="absolute top-4 right-6 z-20 flex items-center gap-2">
            <Link
              href="/karyawan/login"
              className="flex items-center gap-2 bg-white/90 backdrop-blur-sm border border-gray-200 rounded-xl px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-white transition-colors shadow-sm"
            >
              <User className="w-4 h-4" />
              Admin
            </Link>
          </div>

          <div className="relative z-10 w-full max-w-6xl mx-auto px-6 lg:px-12 py-16 grid grid-cols-1 lg:grid-cols-[1fr_420px] gap-12 items-center">
            {/* Left side - Hero text */}
            <div className="flex flex-col gap-7">
              <div className="space-y-4">
                <span className="inline-flex items-center gap-2 rounded-full bg-green-500/20 border border-green-400/40 px-3 py-1 text-xs font-bold tracking-widest text-green-300">
                  SMARTVIS
                  <span className="font-normal text-white/60 tracking-normal">Smart Visitor Management System</span>
                </span>
                <h1 className="text-4xl md:text-5xl font-extrabold text-white leading-tight tracking-tight drop-shadow-md">
                  Selamat Datang di{" "}
                  <span className="text-green-400">PT Pupuk Kujang</span>
                </h1>
                <p className="text-white/70 leading-relaxed text-sm md:text-base max-w-lg">
                  Kawasan industri pupuk terpadu sejak 1975. Demi keamanan dan
                  kenyamanan bersama, seluruh tamu wajib melakukan registrasi
                  sebelum memasuki area perusahaan.
                </p>
              </div>

              {/* Warning pop-up */}
              <div className="flex items-start gap-3 bg-red-500/20 border border-red-400/30 rounded-xl p-4 max-w-lg">
                <div className="w-8 h-8 bg-red-500/30 rounded-full flex items-center justify-center shrink-0">
                  <Info className="w-4 h-4 text-red-300" />
                </div>
                <p className="text-sm text-red-200 leading-relaxed font-medium">
                  Seluruh tamu diwajibkan mengisi formulir ini untuk mendapatkan
                  akses ke area perusahaan.
                </p>
              </div>
            </div>

            {/* Right side - Buku Tamu Digital card */}
            <div className="bg-white/10 backdrop-blur-md border border-white/20 rounded-2xl shadow-2xl overflow-hidden">
              <div className="p-6 pb-4">
                <h2 className="text-xl font-bold text-white">Buku Tamu Digital</h2>
                <p className="text-sm text-white/60 mt-1 leading-relaxed">
                  Isi formulir registrasi untuk mendapatkan akses masuk ke area perusahaan.
                </p>

                <ol className="mt-4 flex flex-col gap-2.5">
                  <li className="flex items-start gap-3">
                    <span className="w-5 h-5 rounded-full bg-green-500 text-white text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                      1
                    </span>
                    <span className="text-sm text-white/80">
                      Pastikan rencana kunjungan telah disetujui oleh pihak tujuan
                    </span>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="w-5 h-5 rounded-full bg-green-500 text-white text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                      2
                    </span>
                    <span className="text-sm text-white/80">
                      Isi data diri dari tujuan kunjungan
                    </span>
                  </li>
                </ol>
              </div>

              {/* Jenis Kunjungan */}
              <div className="bg-green-600 px-6 py-2.5">
                <h3 className="text-base font-bold text-white text-center tracking-wide">Jenis Kunjungan</h3>
              </div>

              <div className="p-5 space-y-3">
                {/* Tamu Reguler */}
                <div className="bg-white/10 border border-white/20 rounded-xl p-4 hover:bg-white/15 transition-colors">
                  <h4 className="text-base font-bold text-green-400">Tamu Reguler</h4>
                  <p className="text-xs text-white/60 mt-1 leading-relaxed">
                    Tamu Reguler diperuntukkan bagi pertemuan operasional dan bisnis harian
                  </p>
                  <Link href="/registrasi" className="block mt-3">
                    <Button className="bg-green-600 hover:bg-green-500 text-white text-xs h-8 px-4 rounded-lg font-semibold gap-1.5">
                      Lanjut ke Formulir
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Button>
                  </Link>
                </div>

                {/* Tamu VIP */}
                <div className="bg-white/10 border border-white/20 rounded-xl p-4 hover:bg-white/15 transition-colors">
                  <h4 className="text-base font-bold text-green-400">Tamu VIP</h4>
                  <p className="text-xs text-white/60 mt-1 leading-relaxed">
                    Tamu VIP dikhususkan untuk tamu undangan, pejabat instansi, keperluan audit,
                    serta kunjungan industri resmi.
                  </p>
                  <Button
                    onClick={() => setVipModalOpen(true)}
                    className="mt-3 bg-green-600 hover:bg-green-500 text-white text-xs h-8 px-4 rounded-lg font-semibold gap-1.5"
                  >
                    Lanjut ke Formulir
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* AI Chatbot Widget */}
      {chatOpen && (
        <div className="fixed bottom-24 right-6 z-[200] w-80 bg-white rounded-2xl shadow-2xl border border-gray-200 flex flex-col overflow-hidden animate-in slide-in-from-bottom-4">
          {/* Chat header */}
          <div className="bg-green-600 px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 bg-white/20 rounded-full flex items-center justify-center">
                <MessageCircle className="w-4 h-4 text-white" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-white">Layanan Informasi</h4>
              </div>
            </div>
            <button
              onClick={() => setChatOpen(false)}
              className="text-white/80 hover:text-white transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Chat messages */}
          <div className="flex-1 max-h-72 overflow-y-auto p-4 space-y-3 bg-gray-50">
            {chatMessages.map((msg, i) => (
              <div
                key={i}
                className={`flex ${msg.from === "user" ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[85%] px-3.5 py-2.5 rounded-2xl text-sm leading-relaxed whitespace-pre-line ${
                    msg.from === "user"
                      ? "bg-green-600 text-white rounded-br-md"
                      : "bg-white text-gray-700 border border-gray-200 rounded-bl-md shadow-sm"
                  }`}
                >
                  {msg.text}
                </div>
              </div>
            ))}
            {chatLoading && (
              <div className="flex justify-start">
                <div className="bg-white text-gray-500 border border-gray-200 rounded-2xl rounded-bl-md shadow-sm px-3.5 py-2.5 flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-gray-400 animate-bounce [animation-delay:-0.3s]" />
                  <span className="h-1.5 w-1.5 rounded-full bg-gray-400 animate-bounce [animation-delay:-0.15s]" />
                  <span className="h-1.5 w-1.5 rounded-full bg-gray-400 animate-bounce" />
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Chat input */}
          <div className="border-t border-gray-200 p-3 flex items-center gap-2 bg-white">
            <input
              type="text"
              placeholder={chatLoading ? "Memproses…" : "Ada yang bisa kami bantu?"}
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") sendChat();
              }}
              disabled={chatLoading}
              className="flex-1 text-sm border border-gray-200 rounded-xl px-3.5 py-2.5 focus:outline-none focus:border-green-500 bg-gray-50 disabled:opacity-60"
            />
            <button
              onClick={sendChat}
              disabled={chatLoading || !chatInput.trim()}
              aria-label="Kirim pesan"
              className="w-9 h-9 bg-green-600 hover:bg-green-700 text-white rounded-xl flex items-center justify-center shrink-0 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Chat toggle button */}
      <button
        onClick={() => setChatOpen(!chatOpen)}
        className="fixed bottom-6 right-6 z-[200] flex items-center gap-2.5 bg-green-600 hover:bg-green-700 text-white rounded-full pl-5 pr-4 py-3 shadow-lg hover:shadow-xl transition-all"
      >
        <span className="text-sm font-semibold">Ada yang bisa kami bantu?</span>
        <MessageCircle className="w-5 h-5" />
      </button>

      <footer className="bg-white border-t border-gray-200 py-5 px-6 md:px-12">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <p className="text-xs text-black/35">
            &copy; {new Date().getFullYear()} SMARTVIS · PT Pupuk Kujang. Sistem
            Manajemen Kunjungan Tamu.
          </p>
          <a
            href="https://www.pupuk-kujang.co.id"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 text-xs text-black/35 hover:text-green-400 transition-colors"
          >
            <ExternalLink size={12} />
            Website Resmi
          </a>
        </div>
      </footer>

      {/* Modal konfirmasi alur Tamu VIP (bukan redirect) */}
      <Dialog
        open={vipModalOpen}
        onOpenChange={(o) => setVipModalOpen(o)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-green-700">
              <Shield className="h-5 w-5" /> Informasi Kunjungan VIP
            </DialogTitle>
          </DialogHeader>
          <p className="py-2 text-sm leading-relaxed text-slate-600">
            Silakan langsung datang jika sudah terkonfirmasi oleh departemen tujuannya. Jika ada pertanyaan lain, dapat menghubungi departemen tujuan untuk informasi lainnya.
          </p>
          <DialogFooter>
            <Button
              onClick={() => setVipModalOpen(false)}
              className="w-full bg-green-600 hover:bg-green-500 text-white font-semibold"
            >
              Mengerti/Tutup
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
