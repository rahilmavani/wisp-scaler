"use client";

import Link from "next/link";
import { useState } from "react";
import { CheckCircle2, ChevronRight, ShieldAlert } from "lucide-react";
import type { Card as AnswerCard } from "@/lib/agent";
import type { BillView } from "@/lib/bills";
import { api, useLiveEvents } from "@/lib/client";
import { inr } from "@/lib/money";
import { Bars } from "./charts";
import { CallList } from "./calls";
import { OrderLinks, QuotesView } from "./quotes";
import { Qr } from "./qr";
import { Avatar, Badge, Button, StatusBadge } from "./ui";

/** The fixed set of answer cards the assistant can show. The server picks the card and fills it. */
export function AnswerCards({ cards, onSay }: { cards: AnswerCard[]; onSay: (t: string) => void }) {
  return (
    <div className="mt-2 space-y-2">
      {cards.map((c, i) => <One key={i} card={c} onSay={onSay} />)}
    </div>
  );
}

function One({ card, onSay }: { card: AnswerCard; onSay: (t: string) => void }) {
  switch (card.type) {
    case "bill": return <BillMini bill={card.bill} />;
    case "customer": return (
      <Link href={`/customers/${card.customer_id}`} className="flex items-center gap-3 rounded-xl border border-line bg-paper p-3">
        <Avatar name={card.name} size={38} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold">{card.name}</div>
          <div className="text-xs text-muted">
            {card.due_paise > 0 ? <>Due <span className="font-semibold text-ink tabular">{inr(card.due_paise)}</span> · {card.oldest_days} days</> : "Nothing due"}
            {card.limit_paise != null ? <> · Limit {inr(card.limit_paise)}</> : null}
          </div>
          {card.paid ? <div className="text-xs text-muted">{card.paid.label}: <span className="font-semibold text-ink tabular">{inr(card.paid.total_paise)}</span> ({card.paid.count} payments)</div> : null}
        </div>
        {card.limit_paise != null && card.due_paise > card.limit_paise ? <Badge tone="danger">Over limit</Badge> : null}
        <ChevronRight size={16} className="text-muted" />
      </Link>
    );
    case "stats": return (
      <div className="grid grid-cols-2 gap-2">
        {card.items.map((s) => (
          <div key={s.label} className="rounded-xl border border-line bg-paper p-2.5">
            <div className="text-[11px] text-muted">{s.label}</div>
            <div className="tabular text-lg font-bold">{s.value}</div>
          </div>
        ))}
      </div>
    );
    case "chart": return (
      <div className="rounded-xl border border-line bg-paper p-3">
        <div className="mb-1 text-xs font-semibold text-muted">{card.title}</div>
        <Bars points={card.points.map((p) => ({ label: p.label, value: p.value_paise }))} height={90} />
      </div>
    );
    case "dues": return (
      <div className="overflow-hidden rounded-xl border border-line bg-paper">
        {card.rows.slice(0, 8).map((d) => (
          <Link key={d.customer_id} href={`/customers/${d.customer_id}`} className="flex items-center justify-between border-b border-line px-3 py-2 last:border-0">
            <span className="truncate text-sm">{d.name}</span>
            <span className="text-right text-xs text-muted"><span className="tabular font-semibold text-ink">{inr(d.total_paise)}</span> · {d.oldest_days}d</span>
          </Link>
        ))}
        {card.rows.length > 8 ? <Link href="/customers?filter=dues" className="block px-3 py-2 text-center text-xs font-semibold text-brand">See all {card.rows.length}</Link> : null}
      </div>
    );
    case "calls": return <CallList ids={card.ids} title={card.title} />;
    case "quotes": return <QuotesView requestId={card.request_id} compact />;
    case "summary": return (
      <div className="rounded-xl border border-line bg-paper p-3">
        <div className="mb-1 text-xs font-semibold text-muted">{card.title}</div>
        {card.lines.map((l, i) => (
          <div key={i} className={i === card.lines.length - 1 && l.startsWith("Total") ? "mt-1 border-t border-line pt-1 text-sm font-bold tabular" : "text-sm tabular"}>{l}</div>
        ))}
      </div>
    );
    case "examples": return (
      <div className="flex flex-wrap gap-1.5">
        {card.phrases.map((p) => (
          <button key={p} onClick={() => onSay(p)} className="rounded-full border border-line bg-paper px-3 py-1.5 text-left text-[12.5px] hover:border-brand">“{p}”</button>
        ))}
      </div>
    );
    case "orders": return <OrderLinks orders={card.orders} />;
    case "approval": return <ApprovalMini id={card.id} text={card.text} status={card.status} />;
  }
}

export function BillMini({ bill }: { bill: BillView }) {
  const [b, setB] = useState(bill);
  const [flash, setFlash] = useState(false);
  useLiveEvents((e) => {
    if (e.type === "bill" && e.id === b.id) {
      void api<BillView>(`/api/bills/${b.id}`).then((nb) => {
        if (nb.status === "paid" && b.status !== "paid") setFlash(true);
        setB(nb);
      });
    }
  });
  return (
    <div className={`overflow-hidden rounded-xl border border-line bg-paper ${flash ? "flash-paid" : ""}`}>
      <div className="flex items-center justify-between border-b border-line px-3 py-2">
        <Link href={`/bills/${b.id}`} className="text-sm font-semibold">{b.number}{b.customer_name ? ` · ${b.customer_name}` : ""}</Link>
        <StatusBadge status={b.status} />
      </div>
      <div className="flex gap-3 p-3">
        <div className="min-w-0 flex-1 space-y-0.5">
          {b.items.map((i) => (
            <div key={i.name} className="flex justify-between text-[13px]">
              <span className="truncate">{i.name} × {i.qty}</span><span className="tabular">{inr(i.total_paise)}</span>
            </div>
          ))}
          <div className="mt-1 flex justify-between border-t border-line pt-1 text-sm font-bold"><span>Total</span><span className="tabular">{inr(b.total_paise)}</span></div>
          {b.status === "paid" ? (
            <div className="mt-1 flex items-center gap-1 text-xs font-semibold text-ok"><CheckCircle2 size={13} /> Paid · auto-matched</div>
          ) : (
            <div className="mt-1 text-[11px] text-muted">Scan with UPI to pay</div>
          )}
        </div>
        {b.status !== "paid" && b.status !== "cancelled" ? <Qr value={b.upi_uri} size={96} /> : null}
      </div>
    </div>
  );
}

function ApprovalMini({ id, text, status }: { id: number; text: string; status: string }) {
  const [s, setS] = useState(status);
  useLiveEvents((e) => { if (e.type === "approval" && e.id === id && e.status) setS(e.status); });
  return (
    <div className="flex items-center gap-2 rounded-xl border border-accent/40 bg-accent-soft p-3 text-sm">
      <ShieldAlert size={16} className="shrink-0 text-accent" />
      <div className="min-w-0 flex-1">{text}</div>
      <Badge tone={s === "approved" ? "ok" : s === "rejected" ? "danger" : "warn"}>{s === "pending" ? "Awaiting owner" : s === "approved" ? "Approved" : s === "rejected" ? "Rejected" : s}</Badge>
    </div>
  );
}

export function ApprovalRow({ id, text, onDone }: { id: number; text: string; onDone?: () => void }) {
  const [busy, setBusy] = useState(false);
  const decide = async (approve: boolean) => {
    setBusy(true);
    try { await api(`/api/approvals/${id}`, { body: { approve } }); onDone?.(); } finally { setBusy(false); }
  };
  return (
    <div className="flex items-center gap-2 rounded-xl border border-accent/40 bg-accent-soft p-3">
      <ShieldAlert size={18} className="shrink-0 text-accent" />
      <div className="min-w-0 flex-1 text-sm">{text}</div>
      <Button size="sm" variant="outline" disabled={busy} onClick={() => decide(false)}>Reject</Button>
      <Button size="sm" disabled={busy} onClick={() => decide(true)}>Approve</Button>
    </div>
  );
}

