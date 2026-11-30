"use client";

import clsx from "clsx";
import { PhoneCall, PhoneOff, CheckCircle2, Link2 } from "lucide-react";
import { useApi } from "@/lib/client";
import { inr } from "@/lib/money";
import { fmtDate } from "@/lib/time";

export interface CallView {
  id: number; kind: "customer" | "supplier"; name: string | null; status: string; outcome: string | null; promised_date: number | null;
  summary: string | null; transcript: { role: string; text: string }[]; link_sent: number; mode: string; amount_paise: number | null; created_at: number;
}

const STATUS: Record<string, string> = { ringing: "Ring ho raha hai…", talking: "Baat ho rahi hai", done: "Call khatam", no_answer: "Phone nahi uthaya", failed: "Call nahi laga" };

/** Live call cards: the conversation appears line by line while the AI caller talks. */
export function CallList({ ids, title }: { ids: number[]; title?: string }) {
  const { data } = useApi<{ calls: CallView[] }>(ids.length ? `/api/calls?ids=${ids.join(",")}` : null, (e) => e.type === "call" && ids.includes(e.id ?? -1));
  const calls = data?.calls ?? [];
  return (
    <div className="space-y-2">
      {title ? <div className="text-xs font-semibold text-muted">{title}</div> : null}
      {calls.map((c) => <CallCard key={c.id} call={c} />)}
    </div>
  );
}

export function CallCard({ call: c }: { call: CallView }) {
  const live = c.status === "ringing" || c.status === "talking";
  return (
    <div className={clsx("rounded-xl border p-3", live ? "border-brand/40 bg-brand-soft/40" : "border-line bg-paper")}>
      <div className="flex items-center gap-2">
        <span className={clsx("relative flex h-8 w-8 items-center justify-center rounded-full", live ? "bg-brand text-white" : c.status === "done" ? "bg-ok-soft text-ok" : "bg-danger-soft text-danger")}>
          {live ? <span className="pulse-ring absolute inset-0 rounded-full bg-brand" /> : null}
          {c.status === "no_answer" || c.status === "failed" ? <PhoneOff size={15} /> : c.status === "done" ? <CheckCircle2 size={15} /> : <PhoneCall size={15} className="relative" />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold">{c.name}</div>
          <div className="text-xs text-muted">
            {STATUS[c.status] ?? c.status}
            {c.kind === "customer" && c.amount_paise ? ` · ${inr(c.amount_paise)}` : ""}
            {c.mode === "demo" ? " · demo call" : ""}
          </div>
        </div>
        {c.link_sent ? <span className="flex items-center gap-1 rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-brand-ink"><Link2 size={11} /> Link bheja</span> : null}
      </div>
      {c.transcript.length ? (
        <div className="mt-2 space-y-1.5">
          {c.transcript.map((l, i) => (
            <div key={i} className={clsx("rise flex", l.role === "agent" ? "justify-start" : "justify-end")}>
              <div className={clsx("max-w-[85%] rounded-2xl px-3 py-1.5 text-[13px] leading-snug", l.role === "agent" ? "rounded-bl-sm bg-paper text-ink shadow-sm" : "rounded-br-sm bg-[#dcefe8] text-ink")}>
                <div className="mb-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted">{l.role === "agent" ? "Hisaab (AI)" : c.name?.split(" ")[0]}</div>
                {l.text}
              </div>
            </div>
          ))}
        </div>
      ) : null}
      {!live && c.summary ? (
        <div className="mt-2 rounded-lg bg-bg px-2.5 py-1.5 text-xs">
          <span className="font-semibold">Result: </span>{c.summary}
          {c.promised_date ? <span className="ml-1 font-semibold text-brand-ink">· Promise {fmtDate(c.promised_date)}</span> : null}
        </div>
      ) : null}
    </div>
  );
}
