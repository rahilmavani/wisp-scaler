"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Mic, Plus, Trash2 } from "lucide-react";
import { api, useApi } from "@/lib/client";
import { inr } from "@/lib/money";
import type { CustomerRow } from "@/lib/customers";
import type { Item } from "@/lib/match";
import { useAssistant } from "@/components/assistant";
import { Button, Card, Input, Label, PageHeader } from "@/components/ui";

/** Typing fallback for bills. The quick way is to say it: "2 kilo cheeni, ek tel, Verma ji ke liye". */
export default function NewBill() {
  const router = useRouter();
  const { say } = useAssistant();
  const { data: cust } = useApi<{ customers: CustomerRow[] }>("/api/customers");
  const { data: cat } = useApi<{ items: Item[] }>("/api/items");
  const [customerId, setCustomerId] = useState<string>("");
  const [lines, setLines] = useState([{ name: "", qty: "1" }]);
  const [gst, setGst] = useState("");
  const [due, setDue] = useState("7");
  const [err, setErr] = useState("");

  const price = (name: string) => cat?.items.find((i) => i.name === name)?.price_paise ?? 0;
  const total = lines.reduce((s, l) => s + price(l.name) * (Number(l.qty) || 0), 0);

  const save = async () => {
    setErr("");
    try {
      const r = await api<{ bill: { id: number } }>("/api/bills", {
        body: { customer_id: customerId ? Number(customerId) : null, items: lines.filter((l) => l.name).map((l) => ({ name: l.name, qty: Number(l.qty) || 1 })), gst_number: gst || null, due_days: Number(due) || 7 },
      });
      router.push(`/bills/${r.bill.id}`);
    } catch (e) { setErr((e as Error).message); }
  };

  return (
    <div>
      <PageHeader title="Naya bill" back="/bills" />
      <div className="space-y-3 px-4 pt-3">
        <button onClick={() => say("2 kilo cheeni, ek Fortune tel, do Parle-G, Verma ji ke liye")} className="flex w-full items-center gap-3 rounded-2xl bg-brand-soft p-3 text-left text-sm text-brand-ink">
          <Mic size={18} className="shrink-0" />
          <span>Bol ke bhi bana sakte ho: <b>“2 kilo cheeni, ek Fortune tel, Verma ji ke liye”</b></span>
        </button>
        <Card className="space-y-3">
          <div>
            <Label>Customer</Label>
            <select value={customerId} onChange={(e) => setCustomerId(e.target.value)} className="h-11 w-full rounded-xl border border-line bg-paper px-2 text-[15px]">
              <option value="">Walk-in (sirf QR)</option>
              {cust?.customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div>
            <Label>Saaman</Label>
            <div className="space-y-2">
              {lines.map((l, i) => (
                <div key={i} className="flex gap-2">
                  <select value={l.name} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} className="h-11 min-w-0 flex-1 rounded-xl border border-line bg-paper px-2 text-[15px]">
                    <option value="">Item chuno</option>
                    {cat?.items.map((it) => <option key={it.id} value={it.name}>{it.name} · {inr(it.price_paise)}/{it.unit}</option>)}
                  </select>
                  <Input value={l.qty} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, qty: e.target.value.replace(/[^\d.]/g, "") } : x)))} inputMode="decimal" className="!w-16 text-center" />
                  <button onClick={() => setLines(lines.filter((_, j) => j !== i))} className="px-1 text-muted" aria-label="Remove"><Trash2 size={17} /></button>
                </div>
              ))}
            </div>
            <Button variant="ghost" size="sm" className="mt-1" onClick={() => setLines([...lines, { name: "", qty: "1" }])}><Plus size={14} /> Item jodo</Button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div><Label>GST number (B2B, optional)</Label><Input value={gst} onChange={(e) => setGst(e.target.value.toUpperCase())} placeholder="27AAAA…" /></div>
            <div><Label>Due (din mein)</Label><Input value={due} onChange={(e) => setDue(e.target.value.replace(/[^\d]/g, ""))} inputMode="numeric" /></div>
          </div>
          <div className="flex items-center justify-between border-t border-line pt-2 text-base font-bold">
            <span>Total{gst ? " + 5% GST" : ""}</span><span className="tabular">{inr(gst ? Math.round(total * 1.05) : total)}</span>
          </div>
          {err ? <div className="text-xs text-danger">{err}</div> : null}
          <Button size="lg" className="w-full" onClick={save}>Bill banao</Button>
        </Card>
      </div>
    </div>
  );
}
