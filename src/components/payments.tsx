"use client";

import { inr } from "@/lib/money";
import { fmtDate, fmtTime } from "@/lib/time";
import { Card } from "./ui";

export interface Pay { id: number; amount_paise: number; method: string; paid_at: number; label: string | null; category: string | null; customer_id?: number | null; name?: string | null }

export function PaymentsList({ rows, showDate = false }: { rows: Pay[]; showDate?: boolean }) {
  return (
    <Card className="!p-0">
      {rows.map((p) => (
        <div key={p.id} className="flex items-center gap-3 border-b border-line px-3 py-2.5 last:border-0">
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold">{p.name ?? "Walk-in"}</div>
            <div className="truncate text-xs text-muted">
              {p.label ?? "Payment"}{p.category ? <span className="ml-1 rounded bg-bg px-1 py-px text-[10px]">{p.category}</span> : null}
            </div>
          </div>
          <div className="text-right">
            <div className="tabular text-sm font-bold text-ok">+{inr(p.amount_paise)}</div>
            <div className="text-[11px] text-muted">{showDate ? `${fmtDate(p.paid_at)}, ` : ""}{fmtTime(p.paid_at)} · {p.method === "cash" ? "Cash" : "UPI"}</div>
          </div>
        </div>
      ))}
    </Card>
  );
}
