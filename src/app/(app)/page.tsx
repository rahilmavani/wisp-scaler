"use client";

import clsx from "clsx";
import Link from "next/link";
import { useState } from "react";
import { AlertTriangle, BellRing, ChevronRight, Phone, TrendingDown, UserX, HandCoins } from "lucide-react";
import { useApi } from "@/lib/client";
import { inr } from "@/lib/money";
import { fmtDate } from "@/lib/time";
import { useMe } from "@/components/app-shell";
import { useAssistant } from "@/components/assistant";
import { ApprovalRow } from "@/components/answer-cards";
import { Bars, HourBars } from "@/components/charts";
import { Avatar, Badge, Button, Card, Empty, SectionTitle, Spinner, Stat } from "@/components/ui";
import type { Due } from "@/lib/customers";
import { PaymentsList, type Pay } from "@/components/payments";

interface HomeData {
  role: "owner" | "staff";
  dues_total_paise: number; dues: Due[]; to_call: Due[];
  promised: { customer_id: number; name: string; amount_paise: number | null; promised_date: number }[];
  latest: Pay[];
  today?: { total: number; count: number }; week?: { total: number; count: number }; month?: { total: number; count: number };
  repeat_customers?: number;
  trend?: { d7: { day: number; total_paise: number }[]; d30: { day: number; total_paise: number }[]; d90: { day: number; total_paise: number }[] };
  peak?: { hour: number; total_paise: number }[];
  alerts?: { kind: string; text: string; customer_id?: number }[];
  staff?: { id: number; name: string; bills: number; billed_paise: number; udhaar_count: number; udhaar_paise: number; collected_paise: number }[];
  me?: { bills: number; billed_paise: number; udhaar_count: number; udhaar_paise: number; collected_paise: number };
  approvals: { id: number; text: string }[];
}

export default function HomePage() {
  const me = useMe();
  const { data, reload } = useApi<HomeData>("/api/home");
  const { say } = useAssistant();
  const [range, setRange] = useState<"d7" | "d30" | "d90">("d7");
  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 17 ? "Namaste" : "Good evening";

  return (
    <div>
      <div className="bg-paper px-4 pb-4 pt-4">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-xs text-muted">{greet}, {me.user.name.split(" ")[0]} ji</div>
            <div className="text-lg font-black">{me.shop.name}</div>
          </div>
          {data?.approvals.length ? (
            <span className="relative rounded-full bg-accent-soft p-2 text-accent"><BellRing size={20} /><span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold text-white">{data.approvals.length}</span></span>
          ) : null}
        </div>
        {me.clock.offset_days ? <div className="mt-2"><Badge tone="warn">Demo clock: +{me.clock.offset_days} din</Badge></div> : null}
      </div>

      {!data ? <Spinner /> : data.role === "staff" ? <StaffHome data={data} /> : (
        <div className="px-4">
          <div className="mt-3 grid grid-cols-2 gap-2.5">
            <div className="col-span-2">
              <Stat tone="brand" label="Aaj ka collection" value={inr(data.today!.total)} sub={`${data.today!.count} payments · ${data.repeat_customers} purane customers aaye`} />
            </div>
            <Stat label="Is hafte" value={inr(data.week!.total)} sub={`${data.week!.count} payments`} />
            <Stat label="Is mahine" value={inr(data.month!.total)} sub={`${data.month!.count} payments`} />
          </div>

          {data.approvals.length ? (
            <>
              <SectionTitle>Approval chahiye</SectionTitle>
              <div className="space-y-2">{data.approvals.map((a) => <ApprovalRow key={a.id} id={a.id} text={a.text} onDone={reload} />)}</div>
            </>
          ) : null}

          {data.alerts?.length ? (
            <>
              <SectionTitle>Dhyan dein</SectionTitle>
              <div className="space-y-2">
                {data.alerts.map((a, i) => (
                  <Card key={i} className="flex items-center gap-3 !p-3">
                    <span className={clsx("flex h-8 w-8 shrink-0 items-center justify-center rounded-full", a.kind === "slow_day" ? "bg-accent-soft text-accent" : a.kind === "promise" ? "bg-brand-soft text-brand" : "bg-danger-soft text-danger")}>
                      {a.kind === "slow_day" ? <TrendingDown size={16} /> : a.kind === "promise" ? <HandCoins size={16} /> : <UserX size={16} />}
                    </span>
                    <div className="flex-1 text-sm">{a.text}</div>
                    {a.customer_id ? <Link href={`/customers/${a.customer_id}`}><ChevronRight size={16} className="text-muted" /></Link> : null}
                  </Card>
                ))}
              </div>
            </>
          ) : null}

          <SectionTitle action={data.to_call.length ? <Button size="sm" variant="soft" onClick={() => say("Jinka 15 din se zyada baaki hai, sabko yaad dila do")}><Phone size={14} /> Sabko call</Button> : null}>Aaj kisko call karein</SectionTitle>
          <Card className="!p-0">
            {data.promised.length === 0 && data.to_call.length === 0 ? <Empty>Aaj koi call baaki nahi.</Empty> : null}
            {data.promised.map((p) => (
              <Link key={`p${p.customer_id}`} href={`/customers/${p.customer_id}`} className="flex items-center gap-3 border-b border-line px-3 py-2.5 last:border-0">
                <Avatar name={p.name} size={34} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold">{p.name}</div>
                  <div className="text-xs text-brand-ink">Call pe promise: {fmtDate(p.promised_date)}</div>
                </div>
                <Badge tone="brand">Promise</Badge>
              </Link>
            ))}
            {data.to_call.filter((d) => !data.promised.some((p) => p.customer_id === d.customer_id)).map((d) => (
              <Link key={d.customer_id} href={`/customers/${d.customer_id}`} className="flex items-center gap-3 border-b border-line px-3 py-2.5 last:border-0">
                <Avatar name={d.name} size={34} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold">{d.name}</div>
                  <div className="text-xs text-muted">{d.oldest_days} din se baaki</div>
                </div>
                <span className="tabular text-sm font-bold">{inr(d.total_paise)}</span>
              </Link>
            ))}
          </Card>

          <SectionTitle action={
            <div className="flex rounded-lg bg-paper p-0.5 text-xs font-semibold">
              {(["d7", "d30", "d90"] as const).map((r) => (
                <button key={r} onClick={() => setRange(r)} className={clsx("rounded-md px-2 py-1", range === r ? "bg-brand text-white" : "text-muted")}>{r.slice(1)} din</button>
              ))}
            </div>
          }>Sale</SectionTitle>
          <Card>
            <Bars points={data.trend![range].map((p) => ({ label: fmtDate(p.day), value: p.total_paise }))} />
          </Card>

          <SectionTitle>Busy time (roz ka average)</SectionTitle>
          <Card><HourBars points={data.peak!} /></Card>

          <SectionTitle action={<Link href="/customers?filter=dues" className="text-xs font-semibold text-brand">Sab dekho</Link>}>Baaki payments · {inr(data.dues_total_paise)}</SectionTitle>
          <Card className="!p-0">
            {data.dues.map((d) => (
              <Link key={d.customer_id} href={`/customers/${d.customer_id}`} className="flex items-center justify-between border-b border-line px-3 py-2.5 last:border-0">
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold">{d.name}</div>
                  <div className="text-xs text-muted">{d.oldest_days} din{d.credit_limit_paise != null && d.total_paise > d.credit_limit_paise ? " · limit cross" : ""}</div>
                </div>
                <span className={clsx("tabular text-sm font-bold", d.oldest_days > 15 && "text-danger")}>{inr(d.total_paise)}</span>
              </Link>
            ))}
          </Card>

          {data.staff?.length ? (
            <>
              <SectionTitle>Staff · aaj</SectionTitle>
              <Card className="!p-0">
                {data.staff.map((s) => (
                  <div key={s.id} className="flex items-center gap-3 border-b border-line px-3 py-2.5 last:border-0">
                    <Avatar name={s.name} size={32} />
                    <div className="flex-1 text-sm font-semibold">{s.name}</div>
                    <div className="text-right text-xs text-muted">
                      <div>{s.bills} bills · <span className="tabular text-ink">{inr(s.billed_paise)}</span></div>
                      <div>Udhaar <span className="tabular text-ink">{inr(s.udhaar_paise)}</span> · Collect <span className="tabular text-ink">{inr(s.collected_paise)}</span></div>
                    </div>
                  </div>
                ))}
              </Card>
            </>
          ) : null}

          <SectionTitle>Latest payments</SectionTitle>
          <PaymentsList rows={data.latest} />
        </div>
      )}
    </div>
  );
}

function StaffHome({ data }: { data: HomeData }) {
  const { say } = useAssistant();
  return (
    <div className="px-4">
      <div className="mt-3 grid grid-cols-2 gap-2.5">
        <Stat tone="brand" label="Aapke bills aaj" value={String(data.me?.bills ?? 0)} sub={inr(data.me?.billed_paise ?? 0)} />
        <Stat label="Udhaar diya" value={inr(data.me?.udhaar_paise ?? 0)} sub={`${data.me?.udhaar_count ?? 0} entries`} />
      </div>
      <Card className="mt-3 flex items-start gap-3 !bg-accent-soft">
        <AlertTriangle size={18} className="mt-0.5 shrink-0 text-accent" />
        <div className="text-sm">Staff mode: aap bill, udhaar aur payment likh sakte ho. Limit se zyada udhaar owner ke approval ke baad hi likha jayega.</div>
      </Card>
      <SectionTitle>Bol ke dekho</SectionTitle>
      <div className="flex flex-wrap gap-2">
        {["Ramesh ko 200 udhaar likho", "2 kilo cheeni, ek Fortune tel, Verma ji ke liye", "Sunita ne 500 diye", "Ramesh Patel ka kitna baaki hai"].map((p) => (
          <button key={p} onClick={() => say(p)} className="rounded-full border border-line bg-paper px-3 py-1.5 text-[13px]">“{p}”</button>
        ))}
      </div>
      <SectionTitle>Baaki payments</SectionTitle>
      <Card className="!p-0">
        {data.dues.map((d) => (
          <Link key={d.customer_id} href={`/customers/${d.customer_id}`} className="flex items-center justify-between border-b border-line px-3 py-2.5 last:border-0">
            <span className="truncate text-sm font-semibold">{d.name}</span>
            <span className="tabular text-sm font-bold">{inr(d.total_paise)}</span>
          </Link>
        ))}
      </Card>
      <SectionTitle>Latest payments</SectionTitle>
      <PaymentsList rows={data.latest} />
    </div>
  );
}
