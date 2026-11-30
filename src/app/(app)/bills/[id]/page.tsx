"use client";

import clsx from "clsx";
import Link from "next/link";
import { use, useState } from "react";
import { CheckCircle2, Copy, Mail, MessageCircle, Phone, Bell, XCircle, BadgeCheck } from "lucide-react";
import { api, useApi } from "@/lib/client";
import { inr } from "@/lib/money";
import { fmtDate, fmtDateTime } from "@/lib/time";
import type { BillView } from "@/lib/bills";
import { useMe } from "@/components/app-shell";
import { CallCard, type CallView } from "@/components/calls";
import { Qr } from "@/components/qr";
import { Button, Card, PageHeader, SectionTitle, Spinner, StatusBadge } from "@/components/ui";

export default function BillPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const me = useMe();
  const owner = me.user.role === "owner";
  const { data: b, reload } = useApi<BillView>(`/api/bills/${id}`, (e) => (e.type === "bill" && e.id === Number(id)) || e.type === "call");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [callIds, setCallIds] = useState<number[]>([]);

  if (!b) return <><PageHeader title="Bill" back="/bills" /><Spinner /></>;
  const unpaid = b.status === "pending" || b.status === "overdue";

  const act = async (action: string) => {
    setBusy(true);
    setMsg("");
    try {
      const r = await api<{ whatsapp_url?: string; emailed?: boolean; note?: string; call_id?: number }>(`/api/bills/${b.id}/${action}`, { method: "POST" });
      if (r.whatsapp_url) window.open(r.whatsapp_url, "_blank");
      if (r.call_id) setCallIds((c) => [r.call_id!, ...c]);
      if (r.note) setMsg(r.note);
      else if (action === "email") setMsg(r.emailed ? "Email bhej diya." : "Email ready.");
      else if (action === "remind") setMsg("Reminder bhej diya.");
      void reload();
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  };

  const calls: CallView[] = b.calls.map((k) => ({ ...k, kind: "customer", name: b.customer_name, amount_paise: b.total_paise }));

  return (
    <div>
      <PageHeader title={b.number} back="/bills" sub={b.customer_name ?? "Walk-in"} right={<StatusBadge status={b.status} />} />
      <div className="px-4 pt-3">
        <Card className={clsx(b.status === "paid" && "border-ok/40")}>
          {b.status === "paid" ? (
            <div className="mb-3 flex items-center gap-2 rounded-xl bg-ok-soft px-3 py-2 text-sm font-semibold text-ok">
              <BadgeCheck size={18} /> Paid · auto-matched {b.paid_at ? `· ${fmtDateTime(b.paid_at)}` : ""}
            </div>
          ) : null}
          <div className="space-y-1">
            {b.items.map((i) => (
              <div key={i.name} className="flex justify-between text-sm">
                <span>{i.name} <span className="text-muted">× {i.qty} {i.unit}{i.qty !== 1 ? ` @ ${inr(i.price_paise)}` : ""}</span></span>
                <span className="tabular">{inr(i.total_paise)}</span>
              </div>
            ))}
            {b.gst_paise ? <div className="flex justify-between border-t border-line pt-1 text-sm text-muted"><span>GST 5% ({b.gst_number})</span><span className="tabular">{inr(b.gst_paise)}</span></div> : null}
            <div className="flex justify-between border-t border-line pt-1.5 text-base font-black"><span>Total</span><span className="tabular">{inr(b.total_paise)}</span></div>
          </div>
          <div className="mt-2 text-xs text-muted">
            Bana {fmtDate(b.created_at)}{b.created_by_name ? ` · ${b.created_by_name} ne banaya` : ""}{b.due_date ? ` · due ${fmtDate(b.due_date)}` : ""}{b.recurring_id ? " · recurring" : ""}
          </div>
        </Card>

        {unpaid ? (
          <Card className="mt-3 flex flex-col items-center">
            <Qr value={b.upi_uri} size={180} />
            <div className="mt-2 text-xs text-muted">Kisi bhi UPI app se scan karo</div>
            <button onClick={() => { void navigator.clipboard.writeText(b.pay_url); setMsg("Payment link copy ho gaya."); }} className="mt-2 flex items-center gap-1 text-xs font-semibold text-brand"><Copy size={12} /> Payment link copy karo</button>
            <Link href={`/pay/${b.pay_token}`} target="_blank" className="mt-1 text-[11px] text-muted underline">Customer ka pay page kholo</Link>
          </Card>
        ) : null}

        {unpaid ? (
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button variant="outline" disabled={busy} onClick={() => act("whatsapp")}><MessageCircle size={15} /> WhatsApp</Button>
            <Button variant="outline" disabled={busy || !b.customer_email} onClick={() => act("email")}><Mail size={15} /> Email</Button>
            <Button variant="outline" disabled={busy || !b.customer_id} onClick={() => act("remind")}><Bell size={15} /> Reminder</Button>
            {owner ? <Button variant="outline" disabled={busy || !b.customer_id} onClick={() => act("call")}><Phone size={15} /> AI call</Button> : <span />}
            <Button variant="soft" disabled={busy} onClick={() => act("paid")}><CheckCircle2 size={15} /> Paid mark karo</Button>
            {owner ? <Button variant="danger" disabled={busy} onClick={() => act("cancel")}><XCircle size={15} /> Cancel</Button> : null}
          </div>
        ) : null}
        {msg ? <div className="mt-2 text-xs text-brand-ink">{msg}</div> : null}

        {calls.length || callIds.length ? (
          <>
            <SectionTitle>Calls</SectionTitle>
            <div className="space-y-2">{calls.map((k) => <CallCard key={k.id} call={k} />)}</div>
          </>
        ) : null}

        <SectionTitle>History</SectionTitle>
        <Card>
          <ol className="relative ml-1.5 border-l border-line">
            {b.events.map((e, i) => (
              <li key={i} className="mb-3 ml-4 last:mb-0">
                <span className={clsx("absolute -left-[5px] mt-1.5 h-2.5 w-2.5 rounded-full", e.kind === "paid" ? "bg-ok" : e.kind === "overdue" || e.kind === "cancelled" ? "bg-danger" : e.kind === "call" ? "bg-accent" : "bg-brand")} />
                <div className="text-sm">{e.text}</div>
                <div className="text-[11px] text-muted">{fmtDateTime(e.at)}</div>
              </li>
            ))}
          </ol>
        </Card>
      </div>
    </div>
  );
}
