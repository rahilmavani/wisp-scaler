"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BadgeCheck, Smartphone } from "lucide-react";
import { inr } from "@/lib/money";
import { Qr } from "./qr";

interface PayData {
  shop: string; number: string | null; items: { name: string; qty: number; unit: string; total_paise: number }[];
  total_paise: number; gst_paise: number; status: string; customer: string | null; upi_uri: string; upi_id: string;
}

/** What the customer sees when they open the payment link (no login). */
export function PayPage({ url }: { url: string }) {
  const [d, setD] = useState<PayData | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    fetch(url, { cache: "no-store" }).then(async (r) => {
      const j = await r.json();
      if (!r.ok) setErr(j.error ?? "Link not found"); else setD(j);
    });
  }, [url]);
  useEffect(load, [load]);

  const paid = d?.status === "paid";
  // Paytm's own UPI deep link: same payee, amount and note, opens the Paytm app directly.
  const paytm = d ? d.upi_uri.replace(/^upi:\/\/pay/, "paytmmp://pay") : "";
  const tried = useRef(false);
  useEffect(() => {
    // On a phone, opening the link goes straight to Paytm with everything filled in.
    if (!d || paid || tried.current || !/Android|iPhone|iPad/i.test(navigator.userAgent)) return;
    tried.current = true;
    window.location.href = paytm;
  }, [d, paid, paytm]);
  const pay = async () => {
    setBusy(true);
    const r = await fetch(url, { method: "POST" });
    if (!r.ok) setErr((await r.json()).error ?? "Payment failed");
    load();
    setBusy(false);
  };

  if (err) return <div className="flex flex-1 items-center justify-center p-6 text-sm text-muted">{err}</div>;
  if (!d) return <div className="flex-1" />;
  return (
    <div className="no-scrollbar flex flex-1 flex-col overflow-y-auto bg-paper px-5 pb-10 pt-6">
      <div className="text-xs font-semibold uppercase tracking-wide text-muted">Payment request</div>
      <div className="mt-1 text-xl font-black">{d.shop}</div>
      {d.customer ? <div className="text-sm text-muted">For {d.customer}{d.number ? ` · ${d.number}` : ""}</div> : null}
      <div className="mt-5 rounded-2xl bg-bg p-4">
        {d.items.length ? (
          <div className="mb-2 space-y-1 border-b border-line pb-2">
            {d.items.map((i) => <div key={i.name} className="flex justify-between text-sm"><span>{i.name} × {i.qty}</span><span className="tabular">{inr(i.total_paise)}</span></div>)}
            {d.gst_paise ? <div className="flex justify-between text-sm text-muted"><span>GST</span><span className="tabular">{inr(d.gst_paise)}</span></div> : null}
          </div>
        ) : <div className="mb-1 text-sm text-muted">Amount due</div>}
        <div className="flex items-baseline justify-between"><span className="font-semibold">Total</span><span className="tabular text-3xl font-black">{inr(d.total_paise)}</span></div>
      </div>
      {paid ? (
        <div className="mt-8 flex flex-col items-center text-center">
          <BadgeCheck size={64} className="text-ok" />
          <div className="mt-2 text-xl font-bold">Payment complete</div>
          <div className="text-sm text-muted">Thank you! {d.shop} has been notified.</div>
        </div>
      ) : (
        <>
          <div className="mt-6 flex flex-col items-center">
            <Qr value={d.upi_uri} size={200} />
            <div className="mt-2 text-xs text-muted">UPI ID: <span className="font-mono">{d.upi_id}</span></div>
          </div>
          <a href={paytm} className="mt-6 flex h-12 items-center justify-center gap-2 rounded-xl bg-[#00baf2] font-bold text-white"><Smartphone size={18} /> Pay with Paytm</a>
          <a href={d.upi_uri} className="mt-3 flex h-11 items-center justify-center rounded-xl border border-line text-sm font-semibold">Other UPI app</a>
          <button onClick={pay} disabled={busy} className="mt-3 h-11 rounded-xl border border-line text-sm font-semibold">I’ve paid</button>
        </>
      )}
    </div>
  );
}
