"use client";

import clsx from "clsx";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Search, UserPlus } from "lucide-react";
import { api, useApi } from "@/lib/client";
import { inr } from "@/lib/money";
import { fmtDate } from "@/lib/time";
import type { CustomerRow } from "@/lib/customers";
import { Avatar, Button, Card, Empty, Input, Label, PageHeader, Spinner } from "@/components/ui";
import { Suspense } from "react";

export default function CustomersPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <Customers />
    </Suspense>
  );
}

function Customers() {
  const params = useSearchParams();
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  const [onlyDues, setOnlyDues] = useState(params.get("filter") === "dues");
  const [adding, setAdding] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q), 200);
    return () => clearTimeout(t);
  }, [q]);
  const { data, reload } = useApi<{ customers: CustomerRow[] }>(`/api/customers?q=${encodeURIComponent(debounced)}`);
  const rows = (data?.customers ?? []).filter((c) => !onlyDues || c.due_paise > 0).sort((a, b) => (onlyDues ? b.oldest_days - a.oldest_days : 0));

  return (
    <div>
      <PageHeader title="Customers" sub={data ? `${data.customers.length} customers` : undefined} right={<Button size="sm" variant="soft" onClick={() => setAdding(true)}><UserPlus size={15} /> Naya</Button>} />
      <div className="sticky top-[57px] z-10 space-y-2 bg-bg px-4 pb-2 pt-3">
        <div className="relative">
          <Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Naam ya phone number" className="pl-9" />
        </div>
        <div className="flex gap-2">
          {[["Sab", false], ["Baaki wale", true]].map(([l, v]) => (
            <button key={String(l)} onClick={() => setOnlyDues(v as boolean)} className={clsx("rounded-full px-3 py-1 text-xs font-semibold", onlyDues === v ? "bg-brand text-white" : "bg-paper text-muted")}>{l as string}</button>
          ))}
        </div>
      </div>
      {adding ? <AddCustomer onDone={() => { setAdding(false); void reload(); }} /> : null}
      <div className="px-4">
        {!data ? <Spinner /> : rows.length === 0 ? <Empty>Koi customer nahi mila.</Empty> : (
          <Card className="!p-0">
            {rows.map((c) => (
              <Link key={c.id} href={`/customers/${c.id}`} className="flex items-center gap-3 border-b border-line px-3 py-2.5 last:border-0">
                <Avatar name={c.name} size={38} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold">{c.name}</div>
                  <div className="truncate text-xs text-muted">{c.phone ? `+91 ${c.phone}` : "No phone"}{c.last_paid_at ? ` · last ${fmtDate(c.last_paid_at)}` : ""}</div>
                </div>
                {c.due_paise > 0 ? (
                  <div className="text-right">
                    <div className={clsx("tabular text-sm font-bold", c.oldest_days > 15 ? "text-danger" : "text-ink")}>{inr(c.due_paise)}</div>
                    <div className="text-[11px] text-muted">{c.oldest_days} din</div>
                  </div>
                ) : null}
              </Link>
            ))}
          </Card>
        )}
      </div>
    </div>
  );
}

function AddCustomer({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [err, setErr] = useState("");
  return (
    <Card className="mx-4 mb-3">
      <div className="space-y-2">
        <div><Label>Naam</Label><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Jaise: Suresh Kumar" /></div>
        <div><Label>Phone</Label><Input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="98xxxxxxxx" /></div>
        {err ? <div className="text-xs text-danger">{err}</div> : null}
        <div className="flex gap-2">
          <Button onClick={async () => { try { await api("/api/customers", { body: { name, phone } }); onDone(); } catch (e) { setErr((e as Error).message); } }}>Add karo</Button>
          <Button variant="ghost" onClick={onDone}>Cancel</Button>
        </div>
      </div>
    </Card>
  );
}
