import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import DashboardClient from "./DashboardClient";
import { resolveAdminDb } from "@/lib/pemetaan-admin";

function decodeJwtPayload(token: string) {
  try {
    const base64 = token.split(".")[1];
    const json = Buffer.from(base64, "base64url").toString("utf-8");
    return JSON.parse(json);
  } catch {
    return null;
  }
}

export default async function DashboardPage() {
  const cookieStore = await cookies();
  const token = cookieStore.get("sso_token")?.value;

  let namaKaryawan: string | null = null;
  let username: string | null = null;
  if (token) {
    const payload = decodeJwtPayload(token);
    const user = payload?.user ?? payload;
    namaKaryawan = user?.name ?? null;
    username = user?.username ?? null;
  }
  // Super admin yang kebetulan login via kanal karyawan tidak boleh melihat
  // pesan "Akun Anda belum ditautkan ke departemen manapun" — mereka memang
  // tak terikat satu departemen. Arahkan ke dashboard admin (yang mendukung
  // super admin lintas-departemen), sementara admin departemen tetap di sini.
  const resolved = await resolveAdminDb(username);
  if (resolved.roleDb === "SUPER_ADMIN") {
    redirect("/admin/dashboard");
  }
  const departemen = resolved.departemen;

  return (
    <DashboardClient
      namaKaryawan={namaKaryawan}
      departemen={departemen}
    />
  );
}
