"use client";

import clsx from "clsx";
import { useState } from "react";
import { Crown } from "lucide-react";
import { api, useApi } from "@/lib/client";
import { inr } from "@/lib/money";
import { CallCard, type CallView } from "./calls";
import { Button } from "./ui";
import type { Comparison, WantLine } from "@/lib/suppliers";

interface QuoteReq { id: number; items: WantLine[]; status: string; created_at: number; result: Comparison | null; calls: CallView[] }

/** Supplier rate comparison: one row per item, the cheapest price highlighted, savings vs the regular supplier. */
export function QuotesView({ requestId, showCalls = false, compact = false }: { requestId: number; showCalls?: boolean; compact?: boolean }) {
  const { data, reload } = useApi<QuoteReq>(`/api/quotes/${requestId}`, (e) => (e.type === "quotes" && e.requestId === requestId) || e.type === "call");
  const [busy, setBusy] = useState(false);
  const [orders, setOrders] = useState<{ supplier: string; total_paise: number; whatsapp_url: string }[] | null>(null);
  if (!data) return <div className="h-16 rounded-xl bg-bg" />;
  const r = data.result;
  const order = async (supplier_id?: number) => {
    setBusy(true);
    try {
      const res = await api<{ orders: { supplier: string; total_paise: number; whatsapp_url: string }[] }>(`/api/quotes/${requestId}/order`, { body: { supplier_id } });
      setOrders(res.orders);
      void reload();
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-2">
      {showCalls || !r ? data.calls.map((c) => <CallCard key={c.id} call={c} />) : null}
      {r ? (
        <div className="overflow-hidden rounded-xl border border-line bg-paper">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="bg-bg text-left text-[11px] uppercase tracking-wide text-muted">
                <th className="px-2.5 py-2 font-semibold">Item</th>
                {r.suppliers.map((s) => (
                  <th key={s.id} className="px-1.5 py-2 text-right font-semibold">
                    {s.name.split(" ")[0]}{s.is_regular ? <span className="ml-0.5 text-[9px] text-brand">★</span> : null}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {r.rows.map((row) => (
                <tr key={row.name} className="border-t border-line">
                  <td className="px-2.5 py-2"><div className="font-semibold">{row.name}</div><div className="text-[11px] text-muted">{row.qty} {row.unit}</div></td>
                  {r.suppliers.map((s) => {
                    const p = row.prices.find((x) => x.supplier_id === s.id)?.price_paise;
                    const best = row.best_supplier_id === s.id;
                    return (
                      <td key={s.id} className="px-1.5 py-2 text-right tabular">
                        <span className={clsx("inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5", best && "bg-ok-soft font-bold text-ok")}>
                          {best ? <Crown size={11} /> : null}{p != null ? `₹${(p / 100).toString()}` : "—"}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              ))}
              {!compact ? (
                <>
                  <tr className="border-t border-line text-[11px] text-muted">
                    <td className="px-2.5 py-1.5">Delivery</td>
                    {r.suppliers.map((s) => <td key={s.id} className="px-1.5 py-1.5 text-right">{s.delivery}</td>)}
                  </tr>
                  <tr className="border-t border-line text-[11px] text-muted">
                    <td className="px-2.5 py-1.5">Credit</td>
                    {r.suppliers.map((s) => <td key={s.id} className="px-1.5 py-1.5 text-right">{s.credit_days ? `${s.credit_days} days` : "Cash"}</td>)}
                  </tr>
                </>
              ) : null}
            </tbody>
          </table>
          <div className="flex items-center justify-between border-t border-line bg-ok-soft/60 px-3 py-2">
            <div className="text-xs text-muted">Best total <span className="tabular font-bold text-ink">{inr(r.best_total_paise)}</span></div>
            {r.savings_paise > 0 ? <div className="text-xs font-bold text-ok">{inr(r.savings_paise)} saved</div> : null}
          </div>
        </div>
      ) : null}
      {r && data.status === "done" && !orders ? (
        <div className="flex gap-2">
          <Button size="sm" onClick={() => order()} disabled={busy}>Order at best rates</Button>
          {r.suppliers.filter((s) => s.is_regular).map((s) => (
            <Button key={s.id} size="sm" variant="outline" onClick={() => order(s.id)} disabled={busy}>All from {s.name.split(" ")[0]}</Button>
          ))}
        </div>
      ) : null}
      {data.status === "ordered" && !orders ? <div className="text-xs font-semibold text-ok">Order placed</div> : null}
      {orders ? <OrderLinks orders={orders} /> : null}
    </div>
  );
}

export function OrderLinks({ orders }: { orders: { supplier: string; total_paise: number; whatsapp_url: string }[] }) {
  return (
    <div className="space-y-1.5">
      {orders.map((o) => (
        <a key={o.supplier} href={o.whatsapp_url} target="_blank" rel="noreferrer" className="flex items-center justify-between rounded-xl border border-line bg-paper px-3 py-2 text-sm">
          <span className="font-semibold">{o.supplier}</span>
          <span className="flex items-center gap-2 tabular">{inr(o.total_paise)} <span className="rounded-lg bg-[#25D366] px-2 py-0.5 text-xs font-semibold text-white">WhatsApp</span></span>
        </a>
      ))}
    </div>
  );
}
