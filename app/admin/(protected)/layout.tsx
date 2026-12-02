import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/app-sidebar";
import { resolveAdminDb } from "@/lib/pemetaan-admin";

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    return JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf-8"));
  } catch {
    return null;
  }
}

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const cookieStore = await cookies();
  const adminToken  = cookieStore.get("admin_token")?.value;

  // Boleh masuk panel bila: punya admin_token (jalur admin SSO, seperti semula),
  // ATAU super admin yang login via kanal karyawan (sso_token + role SUPER_ADMIN
  // di AdminDepartemen) — sehingga tier super admin benar-benar bisa dipakai.
  let boleh = Boolean(adminToken);
  if (!boleh) {
    const sso = cookieStore.get("sso_token")?.value;
    if (sso) {
      const payload = decodeJwtPayload(sso);
      const user = (payload?.user ?? payload) as { username?: string } | null;
      const r = await resolveAdminDb(user?.username ?? null);
      if (r.roleDb === "SUPER_ADMIN") boleh = true;
    }
  }
  if (!boleh) {
    redirect("/admin/login");
  }

  return (
    <SidebarProvider>
      <AppSidebar />
      <main className="w-full bg-gray-50 min-h-screen p-3 md:p-2">
        <div className="bg-white rounded-2xl shadow-sm border overflow-hidden min-h-[calc(100vh-40px)]">
          <div className="px-4 py-4 flex items-center gap-3 border-b border-slate-100">
            <SidebarTrigger />
          </div>
          <div className="p-4 md:p-6">
            {children}
          </div>
        </div>
      </main>
    </SidebarProvider>
  );
}