"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Mic, ExternalLink } from "lucide-react";
import { api } from "@/lib/client";
import { Button, Card } from "@/components/ui";
import { useMe } from "@/components/app-shell";

/** First launch: set up Wispr Flow, which does the speech-to-text for the whole app. */
export default function Onboarding() {
  const router = useRouter();
  const me = useMe();
  const [copied, setCopied] = useState(false);

  const copyNames = async () => {
    const [c, i, s] = await Promise.all([
      api<{ customers: { name: string }[] }>("/api/customers"),
      api<{ items: { name: string }[] }>("/api/items"),
      me.user.role === "owner" ? api<{ suppliers: { name: string }[] }>("/api/suppliers") : Promise.resolve({ suppliers: [] }),
    ]);
    const words = [...new Set([...c.customers.map((x) => x.name), ...i.items.map((x) => x.name), ...s.suppliers.map((x) => x.name), "Hisaab Bolo", "udhaar", "baaki"])];
    await navigator.clipboard.writeText(words.join("\n"));
    setCopied(true);
  };

  const done = () => {
    try { localStorage.setItem("hb_onboarded", "1"); } catch { /* ignore */ }
    router.replace("/");
  };

  return (
    <div className="flex min-h-full flex-col bg-paper px-5 pb-28 pt-8">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand text-white"><Mic size={28} /></div>
      <h1 className="mt-5 text-2xl font-bold leading-tight">Hisaab Bolo runs on your voice</h1>
      <p className="mt-2 text-[15px] text-muted">Wispr Flow turns your voice into text. Set it up once, then do everything by speaking: bills, credit, reminder calls, supplier rates.</p>

      <Card className="mt-6">
        <div className="flex items-start gap-3">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-soft text-sm font-bold text-brand-ink">1</span>
          <div className="flex-1">
            <div className="font-semibold">Install Wispr Flow</div>
            <div className="mt-0.5 text-sm text-muted">Flow keyboard on your phone, Flow app on your laptop. It understands Hindi, Hinglish and your own language.</div>
            <a href="https://wisprflow.ai" target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-brand">wisprflow.ai <ExternalLink size={13} /></a>
          </div>
        </div>
      </Card>
      <Card className="mt-3">
        <div className="flex items-start gap-3">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-soft text-sm font-bold text-brand-ink">2</span>
          <div className="flex-1">
            <div className="font-semibold">Add names to Flow’s dictionary</div>
            <div className="mt-0.5 text-sm text-muted">Copy customer, item and supplier names and paste them into Flow’s Dictionary, so “Ramesh” never becomes “Rames”.</div>
            <Button variant="soft" size="sm" className="mt-2" onClick={copyNames}>
              {copied ? <><Check size={15} /> Copied</> : <><Copy size={15} /> Copy names for Flow</>}
            </Button>
          </div>
        </div>
      </Card>
      <Card className="mt-3">
        <div className="flex items-start gap-3">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-soft text-sm font-bold text-brand-ink">3</span>
          <div className="flex-1">
            <div className="font-semibold">Tap the mic and speak</div>
            <div className="mt-0.5 text-sm text-muted">The green mic button at the bottom right. Tap it, hold the Flow button, and try saying: “Aaj kitna aaya?”</div>
          </div>
        </div>
      </Card>
      <Button size="lg" className="mt-8" onClick={done}>Get started</Button>
    </div>
  );
}
