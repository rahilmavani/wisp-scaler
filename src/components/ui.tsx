"use client";

import clsx from "clsx";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { useRouter } from "next/navigation";

export function Card({ className, children, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={clsx("rounded-2xl border border-line bg-paper p-4 shadow-[0_1px_0_rgba(0,0,0,0.03)]", className)} {...rest}>
      {children}
    </div>
  );
}

export function SectionTitle({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mb-2 mt-5 flex items-center justify-between px-1">
      <h2 className="text-[13px] font-semibold uppercase tracking-wide text-muted">{children}</h2>
      {action}
    </div>
  );
}

export function Button({
  variant = "primary", size = "md", className, ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "soft" | "danger" | "outline"; size?: "sm" | "md" | "lg" }) {
  return (
    <button
      className={clsx(
        "inline-flex items-center justify-center gap-1.5 rounded-xl font-semibold transition active:scale-[0.98] disabled:opacity-50",
        size === "sm" && "h-8 px-3 text-[13px]",
        size === "md" && "h-10 px-4 text-sm",
        size === "lg" && "h-12 px-5 text-base",
        variant === "primary" && "bg-brand text-white hover:bg-brand-ink",
        variant === "soft" && "bg-brand-soft text-brand-ink hover:bg-[#d4eae2]",
        variant === "ghost" && "text-brand hover:bg-brand-soft",
        variant === "outline" && "border border-line bg-paper text-ink hover:bg-bg",
        variant === "danger" && "bg-danger-soft text-danger hover:bg-[#f7d9d5]",
        className,
      )}
      {...rest}
    />
  );
}

export function Badge({ tone = "neutral", children }: { tone?: "neutral" | "ok" | "warn" | "danger" | "brand"; children: React.ReactNode }) {
  return (
    <span
      className={clsx(
        "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold",
        tone === "neutral" && "bg-bg text-muted",
        tone === "ok" && "bg-ok-soft text-ok",
        tone === "warn" && "bg-accent-soft text-[#a45a06]",
        tone === "danger" && "bg-danger-soft text-danger",
        tone === "brand" && "bg-brand-soft text-brand-ink",
      )}
    >
      {children}
    </span>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const map: Record<string, [string, "neutral" | "ok" | "warn" | "danger" | "brand"]> = {
    pending: ["Pending", "warn"], overdue: ["Overdue", "danger"], paid: ["Paid", "ok"], cancelled: ["Cancelled", "neutral"],
  };
  const [label, tone] = map[status] ?? [status, "neutral"];
  return <Badge tone={tone}>{label}</Badge>;
}

export function PageHeader({ title, back, right, sub }: { title: React.ReactNode; back?: string | boolean; right?: React.ReactNode; sub?: React.ReactNode }) {
  const router = useRouter();
  return (
    <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-line bg-paper/95 px-3 py-2.5 backdrop-blur">
      {back ? (
        typeof back === "string" ? (
          <Link href={back} className="-ml-1 rounded-full p-1.5 text-ink hover:bg-bg" aria-label="Back"><ChevronLeft size={22} /></Link>
        ) : (
          <button onClick={() => router.back()} className="-ml-1 rounded-full p-1.5 text-ink hover:bg-bg" aria-label="Back"><ChevronLeft size={22} /></button>
        )
      ) : null}
      <div className="min-w-0 flex-1">
        <div className="truncate text-[17px] font-bold">{title}</div>
        {sub ? <div className="truncate text-xs text-muted">{sub}</div> : null}
      </div>
      {right}
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="px-4 py-8 text-center text-sm text-muted">{children}</div>;
}

export function Spinner() {
  return (
    <div className="flex items-center justify-center gap-1 py-10 text-muted">
      <span className="dot h-2 w-2 rounded-full bg-current" />
      <span className="dot h-2 w-2 rounded-full bg-current" />
      <span className="dot h-2 w-2 rounded-full bg-current" />
    </div>
  );
}

export function Stat({ label, value, sub, tone }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: "brand" | "plain" }) {
  return (
    <div className={clsx("rounded-2xl p-3.5", tone === "brand" ? "bg-brand text-white" : "border border-line bg-paper")}>
      <div className={clsx("text-xs font-medium", tone === "brand" ? "text-white/80" : "text-muted")}>{label}</div>
      <div className="tabular mt-0.5 text-[22px] font-bold leading-tight">{value}</div>
      {sub ? <div className={clsx("mt-0.5 text-xs", tone === "brand" ? "text-white/80" : "text-muted")}>{sub}</div> : null}
    </div>
  );
}

export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={clsx("h-11 w-full rounded-xl border border-line bg-paper px-3 text-[15px] outline-none focus:border-brand focus:ring-2 focus:ring-brand/15", props.className)}
    />
  );
}

export function Label({ children }: { children: React.ReactNode }) {
  return <label className="mb-1 block text-xs font-semibold text-muted">{children}</label>;
}

export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  const initials = name.split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  const hue = [...name].reduce((h, c) => h + c.charCodeAt(0), 0) % 360;
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full font-bold"
      style={{ width: size, height: size, fontSize: size * 0.36, background: `hsl(${hue} 45% 90%)`, color: `hsl(${hue} 45% 30%)` }}
    >
      {initials}
    </span>
  );
}
