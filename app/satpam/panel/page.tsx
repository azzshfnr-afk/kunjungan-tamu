import { cookies } from "next/headers";
import PanelClient from "./PanelClient";

export const dynamic = "force-dynamic";

function namaDariToken(token: string | undefined): string | null {
  if (!token) return null;
  try {
    const bagian = token.split(".");
    if (bagian.length < 2) return null;
    const payload = JSON.parse(Buffer.from(bagian[1], "base64url").toString("utf8"));
    const user = payload.user ?? payload;
    return user?.name ?? user?.username ?? null;
  } catch {
    return null;
  }
}

export default async function PanelPage() {
  const store = await cookies();
  const nama = namaDariToken(store.get("petugas_token")?.value);
  return <PanelClient namaPetugas={nama} />;
}
