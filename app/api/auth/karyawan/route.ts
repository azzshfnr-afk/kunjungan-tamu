import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { AKUN_LOKAL } from "@/lib/akun-lokal";

const SSO_BASE_URL = process.env.SSO_BASE_URL;
const SSO_APPLICATION = process.env.SSO_APPLICATION;
const AUTH_MODE = process.env.AUTH_MODE ?? "sso";

/** JWT internal tanpa tanda tangan (konsisten: dashboard & middleware tidak memverifikasi). */
function buatTokenLokal(user: Record<string, unknown>): string {
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  return [b64({ alg: "none", typ: "JWT" }), b64({ user, iat: now, exp: now + 60 * 60 * 8 }), "local"].join(".");
}

async function simpanSesi(accessToken: string, user: {
  id?: unknown; name?: unknown; username?: unknown; pic?: unknown; email?: unknown; organization?: unknown;
}) {
  const cookieStore = await cookies();
  const umum = { secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/", maxAge: 60 * 60 * 8 };
  cookieStore.set("sso_token", accessToken, { httpOnly: true, ...umum });
  cookieStore.set("sso_user", JSON.stringify({
    id: user?.id, name: user?.name, username: user?.username,
    pic: user?.pic, email: user?.email, organization: user?.organization,
  }), { httpOnly: false, ...umum });
}

export async function POST(req: NextRequest) {
  try {
    const { username, password } = await req.json();
    if (!username || !password) {
      return NextResponse.json({ message: "Username dan password wajib diisi." }, { status: 400 });
    }

    // ── MODE LOKAL (demo tanpa SSO) ──
    if (AUTH_MODE === "local") {
      const akun = AKUN_LOKAL.find(
        (a) => a.username.toLowerCase() === String(username).toLowerCase() && a.password === password
      );
      if (!akun) {
        return NextResponse.json({ message: "Username atau password salah." }, { status: 401 });
      }
      const user = {
        id: akun.username, name: akun.name, username: akun.username,
        email: akun.email ?? "", organization: akun.organization ?? "",
      };
      await simpanSesi(buatTokenLokal(user), user);
      return NextResponse.json({ message: "Login berhasil (mode lokal)." }, { status: 200 });
    }

    // ── MODE SSO ──
    if (!SSO_BASE_URL || !SSO_APPLICATION) {
      return NextResponse.json({ message: "Konfigurasi SSO tidak lengkap." }, { status: 500 });
    }
    const formData = new URLSearchParams({ username, password, application: SSO_APPLICATION });
    const ssoRes = await fetch(`${SSO_BASE_URL}/login/`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: formData.toString(),
    });
    const contentType = ssoRes.headers.get("content-type") ?? "";
    if (!contentType.includes("application/json")) {
      const errorText = await ssoRes.text();
      console.error("SSO balikin bukan JSON:", errorText.slice(0, 300));
      return NextResponse.json({ message: "Respon SSO tidak valid (bukan JSON)." }, { status: 502 });
    }
    const ssoData = await ssoRes.json();
    // Bentuk respons NestJS bisa berbeda-beda: terima token di beberapa lokasi.
    const accessToken =
      ssoData?.access_token ?? ssoData?.token ?? ssoData?.data?.access_token ?? ssoData?.data?.token ?? null;
    const user = ssoData?.user ?? ssoData?.data?.user ?? ssoData?.data ?? null;
    if (!ssoRes.ok || !accessToken) {
      return NextResponse.json(
        { message: ssoData?.message || "Login gagal di sistem SSO." },
        { status: ssoRes.status || 401 }
      );
    }
    await simpanSesi(accessToken, user ?? {});
    return NextResponse.json({ message: "Login berhasil." }, { status: 200 });
  } catch (err: any) {
    console.error("Login Error Detail:", err?.message);
    return NextResponse.json({ message: "Terjadi kesalahan server: " + err?.message }, { status: 500 });
  }
}
