"use client";

import clsx from "clsx";
import Link from "next/link";
import { use, useState } from "react";
import { MessageCircle, Pencil, Phone, Repeat, Merge, PhoneOff } from "lucide-react";
import { api, useApi } from "@/lib/client";
import { inr } from "@/lib/money";
import { fmtDate, fmtDateTime } from "@/lib/time";
import type { Profile, CustomerRow } from "@/lib/customers";
import { useMe } from "@/components/app-shell";
import { useAssistant } from "@/components/assistant";
import { PaymentsList } from "@/components/payments";
import { Avatar, Badge, Button, Card, Empty, Input, Label, PageHeader, SectionTitle, Spinner, Stat, StatusBadge } from "@/components/ui";

export default function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const me = useMe();
  const owner = me.user.role === "owner";
  const { say } = useAssistant();
  const { data: p, reload } = useApi<Profile>(`/api/customers/${id}`, (e) => e.type !== "call" || true);
  const [editing, setEditing] = useState(false);
  const [merging, setMerging] = useState(false);
  const [recurring, setRecurring] = useState(false);
  const [amount, setAmount] = useState("");
  const [msg, setMsg] = useState("");

  if (!p) return <><PageHeader title="Customer" back="/customers" /><Spinner /></>;
  const c = p.customer;
  const due = p.due;
  const first = c.name.split(" ")[0];
  const quick = (kind: "udhaar" | "payment") => {
    const n = Number(amount);
    if (!(n > 0)) return;
    setAmount("");
    say(kind === "udhaar" ? `${c.name} ko ${n} udhaar likho` : `${c.name} ne ${n} diye`);
  };
  const call = async () => {
    setMsg("");
    try {
      await api(`/api/customers/${c.id}/call`, { method: "POST" });
      setMsg("Call lag raha hai. Neeche 'Calls' mein dekho.");
      void reload();
    } catch (e) { setMsg((e as Error).message); }
  };
  const remindWa = () => {
    const text = `Namaste ${first} ji, ${me.shop.name} se yaad dila rahe hain: aapka ${inr(due.total_paise)} baaki hai. Dhanyavaad!`;
    window.open(`https://wa.me/91${c.phone ?? ""}?text=${encodeURIComponent(text)}`, "_blank");
  };

  return (
    <div>
      <PageHeader title={c.name} back="/customers" right={<Button size="sm" variant="ghost" onClick={() => setEditing((v) => !v)}><Pencil size={15} /></Button>} />
      <div className="px-4 pt-3">
        <div className="flex items-center gap-3">
          <Avatar name={c.name} size={52} />
          <div className="min-w-0 flex-1">
            <div className="text-sm text-muted">{c.phone ? `+91 ${c.phone}` : "No phone"}{c.email ? ` · ${c.email}` : ""}</div>
            <div className="mt-1 flex flex-wrap gap-1">
              {p.badges.map((b) => <Badge key={b} tone={b === "Regular" || b === "Top customer" ? "brand" : b === "Gone quiet" || b === "Late payer" ? "danger" : "neutral"}>{b}</Badge>)}
              {c.do_not_call ? <Badge tone="neutral"><PhoneOff size={10} className="mr-0.5" /> No calls</Badge> : null}
            </div>
          </div>
        </div>
        {c.notes ? <div className="mt-2 rounded-xl bg-paper px-3 py-2 text-xs text-muted">{c.notes}</div> : null}

        {editing ? <EditCustomer p={p} owner={owner} onDone={() => { setEditing(false); void reload(); }} /> : null}

        <Card className={clsx("mt-3", due.total_paise > 0 && "border-accent/40")}>
          <div className="flex items-start justify-between">
            <div>
              <div className="text-xs text-muted">Baaki</div>
              <div className={clsx("tabular text-2xl font-black", due.total_paise > 0 ? "text-ink" : "text-ok")}>{inr(due.total_paise)}</div>
              <div className="text-xs text-muted">
                {due.total_paise > 0 ? `${due.oldest_days} din se` : "Sab clear"}
                {due.udhaar_paise && due.bills_paise ? ` · udhaar ${inr(due.udhaar_paise)} + bills ${inr(due.bills_paise)}` : ""}
              </div>
            </div>
            <div className="text-right">
              <div className="text-xs text-muted">Udhaar limit</div>
              <div className="tabular text-sm font-bold">{due.credit_limit_paise != null ? inr(due.credit_limit_paise) : "—"}</div>
              {due.credit_limit_paise != null && due.total_paise > due.credit_limit_paise ? <Badge tone="danger">Limit cross</Badge> : null}
            </div>
          </div>
          {due.credit_limit_paise != null ? (
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-bg">
              <div className={clsx("h-full rounded-full", due.total_paise > due.credit_limit_paise ? "bg-danger" : "bg-brand")} style={{ width: `${Math.min(100, (due.total_paise / due.credit_limit_paise) * 100)}%` }} />
            </div>
          ) : null}
          <div className="mt-3 flex gap-2">
            <Input value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" placeholder="₹ amount" className="!h-10" />
            <Button size="md" variant="outline" onClick={() => quick("udhaar")}>Udhaar</Button>
            <Button size="md" variant="soft" onClick={() => quick("payment")}>Mila</Button>
          </div>
          {due.total_paise > 0 ? (
            <div className="mt-2 flex gap-2">
              {owner ? <Button size="sm" onClick={call} disabled={!c.phone || !!c.do_not_call}><Phone size={14} /> AI call</Button> : null}
              <Button size="sm" variant="outline" onClick={remindWa} disabled={!c.phone}><MessageCircle size={14} /> WhatsApp reminder</Button>
            </div>
          ) : null}
          {msg ? <div className="mt-2 text-xs text-brand-ink">{msg}</div> : null}
        </Card>

        <div className="mt-3 grid grid-cols-2 gap-2.5">
          <Stat label="Total diya" value={inr(p.total_paid_paise)} sub={`${p.payments_count} payments`} />
          <Stat label="Last payment" value={p.last_paid_at ? fmtDate(p.last_paid_at) : "—"} sub={p.usual_amount_paise ? `Usually ${inr(p.usual_amount_paise)}` : undefined} />
        </div>
        {p.habit ? <Card className="mt-2.5 !p-3 text-sm"><span className="text-muted">Payment habit: </span><span className="font-semibold">{p.habit}</span></Card> : null}

        <SectionTitle>Pichhle 6 mahine</SectionTitle>
        <Card>
          <div className="flex h-24 items-end gap-2">
            {p.months.map((m) => {
              const max = Math.max(1, ...p.months.map((x) => x.total_paise));
              return (
                <div key={m.label} className="flex flex-1 flex-col items-center justify-end gap-1">
                  <div className="text-[10px] text-muted tabular">{m.total_paise ? `₹${Math.round(m.total_paise / 100000)}k`.replace("₹0k", `₹${Math.round(m.total_paise / 100)}`) : ""}</div>
                  <div className="w-full rounded-t-md bg-brand/80" style={{ height: `${Math.max(3, (m.total_paise / max) * 70)}px` }} />
                  <div className="text-[10px] text-muted">{m.label}</div>
                </div>
              );
            })}
          </div>
        </Card>

        {owner ? (
          <>
            <SectionTitle action={<Button size="sm" variant="ghost" onClick={() => setRecurring((v) => !v)}>{p.recurring.length ? "Badlo" : "Set karo"}</Button>}>Recurring due</SectionTitle>
            {recurring ? <RecurringForm id={c.id} onDone={() => { setRecurring(false); void reload(); }} /> : null}
            {p.recurring.length ? p.recurring.map((r) => (
              <Card key={r.id} className="flex items-center gap-3 !p-3">
                <Repeat size={18} className="text-brand" />
                <div className="flex-1 text-sm">
                  <span className="font-semibold tabular">{inr(r.amount_paise)}</span> {r.frequency === "monthly" ? `har mahine ${r.day} tareekh` : `har hafte (${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][r.day % 7]})`}
                  <div className="text-xs text-muted">Bill 3 din pehle · grace {r.grace_days} din{r.call_remind ? " · unpaid ho to call" : ""}</div>
                </div>
                <Button size="sm" variant="ghost" onClick={async () => { await api(`/api/customers/${c.id}/recurring`, { method: "DELETE" }); void reload(); }}>Band</Button>
              </Card>
            )) : !recurring ? <Card className="!p-3 text-sm text-muted">Koi recurring nahi. Bol ke bhi set kar sakte ho: “{first} ka har mahine 1 tareekh ko 800”.</Card> : null}
          </>
        ) : null}

        {p.calls.length ? (
          <>
            <SectionTitle>Calls</SectionTitle>
            <Card className="!p-0">
              {p.calls.map((k) => (
                <div key={k.id} className="border-b border-line px-3 py-2.5 text-sm last:border-0">
                  <div className="flex justify-between"><span className="font-semibold">{k.outcome === "will_pay" ? "Promise kiya" : k.status === "no_answer" ? "Phone nahi uthaya" : k.status === "ringing" || k.status === "talking" ? "Call chal raha hai" : "Call"}</span><span className="text-xs text-muted">{fmtDateTime(k.created_at)}</span></div>
                  {k.summary ? <div className="text-xs text-muted">{k.summary}</div> : null}
                </div>
              ))}
            </Card>
          </>
        ) : null}

        <SectionTitle>Udhaar khata</SectionTitle>
        {p.ledger.length ? (
          <Card className="!p-0">
            {p.ledger.map((l) => (
              <div key={l.id} className="flex items-center justify-between border-b border-line px-3 py-2.5 last:border-0">
                <div>
                  <div className="text-sm font-semibold">{l.kind === "udhaar" ? "Udhaar diya" : "Wapas mila"}{l.note ? <span className="font-normal text-muted"> · {l.note}</span> : null}</div>
                  <div className="text-[11px] text-muted">{fmtDateTime(l.created_at)}{l.by ? ` · ${l.by} ne likha` : ""}</div>
                </div>
                <span className={clsx("tabular text-sm font-bold", l.kind === "udhaar" ? "text-danger" : "text-ok")}>{l.kind === "udhaar" ? "+" : "−"}{inr(l.amount_paise)}</span>
              </div>
            ))}
          </Card>
        ) : <Card className="!p-3 text-sm text-muted">Koi udhaar entry nahi.</Card>}

        <SectionTitle>Bills</SectionTitle>
        {p.bills.length ? (
          <Card className="!p-0">
            {p.bills.map((b) => (
              <Link key={b.id} href={`/bills/${b.id}`} className="flex items-center justify-between border-b border-line px-3 py-2.5 last:border-0">
                <div><div className="text-sm font-semibold">{b.number}</div><div className="text-[11px] text-muted">{fmtDate(b.created_at)}</div></div>
                <div className="flex items-center gap-2"><span className="tabular text-sm font-bold">{inr(b.total_paise)}</span><StatusBadge status={b.status} /></div>
              </Link>
            ))}
          </Card>
        ) : <Card className="!p-3 text-sm text-muted">Koi bill nahi.</Card>}

        <SectionTitle>Payments</SectionTitle>
        {p.payments.length ? <PaymentsList rows={p.payments} showDate /> : <Empty>Abhi tak koi payment nahi.</Empty>}

        {owner ? (
          <div className="mt-5 pb-4">
            {merging ? <MergeBox id={c.id} name={c.name} onDone={() => setMerging(false)} /> : (
              <Button size="sm" variant="ghost" onClick={() => setMerging(true)}><Merge size={14} /> Duplicate customer ko merge karo</Button>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function EditCustomer({ p, owner, onDone }: { p: Profile; owner: boolean; onDone: () => void }) {
  const c = p.customer;
  const [f, setF] = useState({
    name: c.name, phone: c.phone ?? "", email: c.email ?? "", notes: c.notes ?? "",
    limit: c.credit_limit_paise != null ? String(c.credit_limit_paise / 100) : "", dnc: !!c.do_not_call,
  });
  const [err, setErr] = useState("");
  const save = async () => {
    try {
      await api(`/api/customers/${c.id}`, {
        method: "PATCH",
        body: {
          name: f.name, phone: f.phone, email: f.email, notes: f.notes,
          ...(owner ? { credit_limit_rupees: f.limit === "" ? null : Number(f.limit), do_not_call: f.dnc } : {}),
        },
      });
      onDone();
    } catch (e) { setErr((e as Error).message); }
  };
  return (
    <Card className="mt-3 space-y-2">
      <div><Label>Naam</Label><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
      <div className="grid grid-cols-2 gap-2">
        <div><Label>Phone</Label><Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} inputMode="tel" /></div>
        <div><Label>Email</Label><Input value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></div>
      </div>
      <div><Label>Notes</Label><Input value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></div>
      {owner ? (
        <>
          <div><Label>Udhaar limit (₹, khali = koi limit nahi)</Label><Input value={f.limit} onChange={(e) => setF({ ...f, limit: e.target.value.replace(/[^\d]/g, "") })} inputMode="numeric" /></div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.dnc} onChange={(e) => setF({ ...f, dnc: e.target.checked })} /> Is customer ko AI call mat karo</label>
        </>
      ) : null}
      {err ? <div className="text-xs text-danger">{err}</div> : null}
      <div className="flex gap-2"><Button onClick={save}>Save</Button><Button variant="ghost" onClick={onDone}>Cancel</Button></div>
    </Card>
  );
}

function RecurringForm({ id, onDone }: { id: number; onDone: () => void }) {
  const [f, setF] = useState({ amount: "", frequency: "monthly", day: "1", grace: "3", call: true });
  return (
    <Card className="mb-2 space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <div><Label>Amount (₹)</Label><Input value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value.replace(/[^\d]/g, "") })} inputMode="numeric" /></div>
        <div><Label>Kitni baar</Label>
          <select value={f.frequency} onChange={(e) => setF({ ...f, frequency: e.target.value })} className="h-11 w-full rounded-xl border border-line bg-paper px-2">
            <option value="monthly">Har mahine</option><option value="weekly">Har hafte</option>
          </select>
        </div>
        <div><Label>{f.frequency === "monthly" ? "Tareekh (1-31)" : "Din (0=Sun … 6=Sat)"}</Label><Input value={f.day} onChange={(e) => setF({ ...f, day: e.target.value.replace(/[^\d]/g, "") })} inputMode="numeric" /></div>
        <div><Label>Grace (din)</Label><Input value={f.grace} onChange={(e) => setF({ ...f, grace: e.target.value.replace(/[^\d]/g, "") })} inputMode="numeric" /></div>
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.call} onChange={(e) => setF({ ...f, call: e.target.checked })} /> Unpaid rahe to AI call karo</label>
      <div className="flex gap-2">
        <Button onClick={async () => { await api(`/api/customers/${id}/recurring`, { body: { amount_rupees: Number(f.amount), frequency: f.frequency, day: Number(f.day), grace_days: Number(f.grace), call_remind: f.call } }); onDone(); }}>Save</Button>
        <Button variant="ghost" onClick={onDone}>Cancel</Button>
      </div>
    </Card>
  );
}

function MergeBox({ id, name, onDone }: { id: number; name: string; onDone: () => void }) {
  const [q, setQ] = useState("");
  const { data } = useApi<{ customers: CustomerRow[] }>(`/api/customers?q=${encodeURIComponent(q)}`);
  return (
    <Card className="space-y-2">
      <div className="text-sm"><span className="font-semibold">{name}</span> ki saari history kis customer mein jodni hai?</div>
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Customer dhundho" />
      <div className="max-h-48 overflow-y-auto">
        {(data?.customers ?? []).filter((c) => c.id !== id).slice(0, 8).map((c) => (
          <button key={c.id} onClick={async () => { await api(`/api/customers/${id}/merge`, { body: { into: c.id } }); location.href = `/customers/${c.id}`; }} className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-bg">
            <Avatar name={c.name} size={26} /> {c.name}
          </button>
        ))}
      </div>
      <Button variant="ghost" size="sm" onClick={onDone}>Cancel</Button>
    </Card>
  );
}
