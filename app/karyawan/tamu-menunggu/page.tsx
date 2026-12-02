import { cookies } from "next/headers";
import TamuMenungguClient from "./TamuMenungguClient";
import { departemenDariUsernameDb } from "@/lib/pemetaan-admin";

function decodeJwtPayload(token: string) {
  try {
    const base64 = token.split(".")[1];
    const json = Buffer.from(base64, "base64url").toString("utf-8");
    return JSON.parse(json);
  } catch {
    return null;
  }
}

export default async function TamuMenungguPage() {
  const cookieStore = await cookies();
  const token = cookieStore.get("sso_token")?.value;
  let username: string | null = null;
  if (token) {
    const payload = decodeJwtPayload(token);
    const user = payload?.user ?? payload;
    username = user?.username ?? null;
  }
  const departemen = await departemenDariUsernameDb(username);
  return <TamuMenungguClient departemen={departemen} />;
}
