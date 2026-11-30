"use client";

import clsx from "clsx";
import Link from "next/link";
import { useState } from "react";
import { Plus } from "lucide-react";
import { useApi } from "@/lib/client";
import { inr } from "@/lib/money";
import { fmtDate } from "@/lib/time";
import type { BillListRow } from "@/lib/bills";
import { Button, Card, Empty, PageHeader, Spinner, StatusBadge } from "@/components/ui";

const FILTERS = [["all", "Sab"], ["pending", "Pending"], ["overdue", "Overdue"], ["paid", "Paid"], ["cancelled", "Cancelled"]] as const;

export default function BillsPage() {
  const [status, setStatus] = useState<string>("all");
  const { data } = useApi<{ bills: BillListRow[] }>(`/api/bills?status=${status}`, (e) => e.type === "bill" || e.type === "data" || e.type === "payment");
  const unpaid = (data?.bills ?? []).filter((b) => b.status === "pending" || b.status === "overdue");
  return (
    <div>
      <PageHeader title="Bills" sub={data ? `${unpaid.length} unpaid · ${inr(unpaid.reduce((s, b) => s + b.total_paise, 0))}` : undefined}
        right={<Link href="/bills/new"><Button size="sm" variant="soft"><Plus size={15} /> Naya bill</Button></Link>} />
      <div className="no-scrollbar flex gap-2 overflow-x-auto px-4 pb-2 pt-3">
        {FILTERS.map(([v, l]) => (
          <button key={v} onClick={() => setStatus(v)} className={clsx("shrink-0 rounded-full px-3 py-1 text-xs font-semibold", status === v ? "bg-brand text-white" : "bg-paper text-muted")}>{l}</button>
        ))}
      </div>
      <div className="px-4">
        {!data ? <Spinner /> : data.bills.length === 0 ? <Empty>Koi bill nahi.</Empty> : (
          <Card className="!p-0">
            {data.bills.map((b) => (
              <Link key={b.id} href={`/bills/${b.id}`} className="flex items-center gap-3 border-b border-line px-3 py-2.5 last:border-0">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold">{b.customer_name ?? "Walk-in"}</div>
                  <div className="text-[11px] text-muted">
                    {b.number} · {fmtDate(b.created_at)}
                    {b.status !== "paid" && b.due_date ? ` · due ${fmtDate(b.due_date)}` : ""}
                    {b.last_call === "will_pay" ? " · call pe promise" : ""}
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <span className="tabular text-sm font-bold">{inr(b.total_paise)}</span>
                  <StatusBadge status={b.status} />
                </div>
              </Link>
            ))}
          </Card>
        )}
      </div>
    </div>
  );
}
