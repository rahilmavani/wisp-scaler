"use client";

import clsx from "clsx";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect } from "react";
import { Home, Users, ReceiptText, Truck, Settings } from "lucide-react";
import { useApi } from "@/lib/client";
import { AssistantProvider } from "./assistant";
import { Spinner } from "./ui";

export interface Me {
  user: { id: number; name: string; role: "owner" | "staff" };
  shop: { name: string; upi: string; city: string };
  features: { ai: boolean; real_customer_calls: boolean; real_supplier_calls: boolean; email: boolean; voice: boolean };
  clock: { offset_days: number; now: number };
}

const MeCtx = createContext<Me | null>(null);
export function useMe(): Me {
  const m = useContext(MeCtx);
  if (!m) throw new Error("useMe outside AppShell");
  return m;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { data: me, error } = useApi<Me>("/api/me", (e) => e.type === "data");
  const path = usePathname();
  const router = useRouter();
  useEffect(() => {
    if (!me) return;
    try {
      if (localStorage.getItem("hb_onboarded") !== "1" && path !== "/onboarding") router.replace("/onboarding");
    } catch { /* ignore */ }
  }, [me, path, router]);

  if (error) return <div className="flex flex-1 items-center justify-center p-6 text-center text-sm text-muted">{error}</div>;
  if (!me) return <Spinner />;

  const tabs = [
    { href: "/", label: "Home", icon: Home },
    { href: "/customers", label: "Customers", icon: Users },
    { href: "/bills", label: "Bills", icon: ReceiptText },
    ...(me.user.role === "owner" ? [{ href: "/suppliers", label: "Suppliers", icon: Truck }] : []),
    { href: "/settings", label: me.user.role === "owner" ? "More" : "Profile", icon: Settings },
  ];
  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  const onboarding = path === "/onboarding";

  return (
    <MeCtx.Provider value={me}>
      <AssistantProvider>
        <div className="no-scrollbar relative min-h-0 flex-1 overflow-y-auto pb-24">{children}</div>
        {!onboarding ? (
          <nav className="absolute inset-x-0 bottom-0 z-20 flex border-t border-line bg-paper/95 px-2 pb-5 pt-1.5 backdrop-blur sm:pb-4">
            {tabs.map((t) => (
              <Link key={t.href} href={t.href} className={clsx("flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1 text-[11px] font-semibold", active(t.href) ? "text-brand" : "text-muted")}>
                <t.icon size={21} strokeWidth={active(t.href) ? 2.4 : 1.9} />
                {t.label}
              </Link>
            ))}
          </nav>
        ) : null}
      </AssistantProvider>
    </MeCtx.Provider>
  );
}
