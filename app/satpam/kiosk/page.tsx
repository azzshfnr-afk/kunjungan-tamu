import { Suspense } from "react";
import KioskClient from "./KioskClient";

export const dynamic = "force-dynamic";

export default function KioskPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-900 text-white flex items-center justify-center">
          Menyiapkan kiosk...
        </div>
      }
    >
      <KioskClient />
    </Suspense>
  );
}
