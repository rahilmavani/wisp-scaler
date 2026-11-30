"use client";

import { useState } from "react";
import { Mic, Plus, Trash2, Truck } from "lucide-react";
import { api, useApi } from "@/lib/client";
import { inr } from "@/lib/money";
import { fmtDate } from "@/lib/time";
import type { Item } from "@/lib/match";
import type { Comparison, QuoteLine, Supplier, WantLine } from "@/lib/suppliers";
import { useAssistant } from "@/components/assistant";
import { QuotesView } from "@/components/quotes";
import { Badge, Button, Card, Empty, Input, PageHeader, SectionTitle, Spinner } from "@/components/ui";

interface Overview extends Supplier { owed_paise: number; orders: { id: number; lines: QuoteLine[]; total_paise: number; paid: number; created_at: number }[] }
interface Req { id: number; items: WantLine[]; status: string; created_at: number; result: Comparison | null }

export default function SuppliersPage() {
  const { say } = useAssistant();
  const { data, reload } = useApi<{ suppliers: Overview[]; requests: Req[] }>("/api/suppliers", (e) => e.type === "quotes" || e.type === "data");
  const [asking, setAsking] = useState(false);
  const owed = (data?.suppliers ?? []).reduce((s, x) => s + x.owed_paise, 0);

  return (
    <div>
      <PageHeader title="Suppliers" sub={data ? `Aapko dena hai: ${inr(owed)}` : undefined} right={<Button size="sm" variant="soft" onClick={() => setAsking((v) => !v)}><Plus size={15} /> Rate mangao</Button>} />
      <div className="px-4 pt-3">
        <button onClick={() => say("20 kilo chawal, 10 litre tel chahiye")} className="flex w-full items-center gap-3 rounded-2xl bg-brand-soft p-3 text-left text-sm text-brand-ink">
          <Mic size={18} className="shrink-0" />
          <span>Bolo kya chahiye: <b>“20 kilo chawal, 10 litre tel chahiye”</b>. Hisaab teeno suppliers ko ek saath call karke sabse sasta rate dhundhega.</span>
        </button>
        {asking ? <AskForm onDone={() => { setAsking(false); void reload(); }} /> : null}

        {!data ? <Spinner /> : (
          <>
            {data.requests.length ? (
              <>
                <SectionTitle>Rate comparison</SectionTitle>
                <div className="space-y-4">
                  {data.requests.slice(0, 3).map((r) => (
                    <div key={r.id}>
                      <div className="mb-1 flex items-center justify-between text-xs text-muted">
                        <span>{r.items.map((i) => `${i.qty} ${i.unit} ${i.name}`).join(", ")}</span>
                        <span>{fmtDate(r.created_at)} · {r.status === "calling" ? "call chal rahe" : r.status === "ordered" ? "order ho gaya" : "rates aa gaye"}</span>
                      </div>
                      <QuotesView requestId={r.id} showCalls={r.status === "calling"} />
                      {r.result && r.status === "done" ? (
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {r.result.suppliers.filter((s) => s.is_regular).map((s) => (
                            <Button key={s.id} size="sm" variant="ghost" onClick={async () => { await api(`/api/quotes/${r.id}/match`, { body: { supplier_id: s.id } }); void reload(); }}>
                              {s.name.split(" ")[0]} ko rate match karne bolo
                            </Button>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              </>
            ) : null}

            <SectionTitle>Aapke suppliers</SectionTitle>
            <div className="space-y-2.5">
              {data.suppliers.map((s) => (
                <Card key={s.id}>
                  <div className="flex items-start gap-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-bg text-brand"><Truck size={19} /></span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 font-semibold">{s.name}{s.is_regular ? <Badge tone="brand">Regular</Badge> : null}</div>
                      <div className="text-xs text-muted">+91 {s.phone} · {s.delivery} · {s.credit_days ? `${s.credit_days} din udhaar` : "cash"}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-[11px] text-muted">Dena hai</div>
                      <div className={s.owed_paise ? "tabular font-bold text-danger" : "tabular font-bold"}>{inr(s.owed_paise)}</div>
                    </div>
                  </div>
                  {s.orders.length ? (
                    <div className="mt-2 border-t border-line pt-2">
                      {s.orders.slice(0, 3).map((o) => (
                        <div key={o.id} className="flex items-center justify-between py-1 text-xs">
                          <span className="min-w-0 flex-1 truncate text-muted">{fmtDate(o.created_at)} · {o.lines.map((l) => `${l.name} ${l.qty}`).join(", ")}</span>
                          <span className="tabular ml-2 font-semibold">{inr(o.total_paise)}</span>
                          {o.paid ? <span className="ml-2"><Badge tone="ok">Paid</Badge></span> : (
                            <button onClick={async () => { await api(`/api/suppliers/orders/${o.id}`, { method: "POST" }); void reload(); }} className="ml-2 rounded-lg bg-bg px-2 py-0.5 font-semibold text-brand">Paid?</button>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : null}
                </Card>
              ))}
              {data.suppliers.length === 0 ? <Empty>Koi supplier nahi.</Empty> : null}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function AskForm({ onDone }: { onDone: () => void }) {
  const { data: cat } = useApi<{ items: Item[] }>("/api/items");
  const [lines, setLines] = useState([{ name: "Chawal", qty: "20" }]);
  const [err, setErr] = useState("");
  return (
    <Card className="mt-3 space-y-2">
      {lines.map((l, i) => (
        <div key={i} className="flex gap-2">
          <select value={l.name} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} className="h-11 min-w-0 flex-1 rounded-xl border border-line bg-paper px-2">
            {cat?.items.map((it) => <option key={it.id} value={it.name}>{it.name} ({it.unit})</option>)}
          </select>
          <Input value={l.qty} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, qty: e.target.value.replace(/[^\d.]/g, "") } : x)))} className="!w-20 text-center" inputMode="decimal" />
          <button onClick={() => setLines(lines.filter((_, j) => j !== i))} className="px-1 text-muted" aria-label="Remove"><Trash2 size={17} /></button>
        </div>
      ))}
      <Button size="sm" variant="ghost" onClick={() => setLines([...lines, { name: cat?.items[0]?.name ?? "", qty: "1" }])}><Plus size={14} /> Item</Button>
      {err ? <div className="text-xs text-danger">{err}</div> : null}
      <Button className="w-full" onClick={async () => {
        try { await api("/api/quotes", { body: { items: lines.map((l) => ({ name: l.name, qty: Number(l.qty) || 1 })) } }); onDone(); } catch (e) { setErr((e as Error).message); }
      }}>Suppliers ko call karo</Button>
    </Card>
  );
}
