"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CheckCircle2, Circle, Clock, LogOut, Mic, RotateCcw } from "lucide-react";
import { api } from "@/lib/client";
import { useMe } from "@/components/app-shell";
import { Avatar, Badge, Button, Card, Input, Label, PageHeader, SectionTitle } from "@/components/ui";

export default function SettingsPage() {
  const me = useMe();
  const owner = me.user.role === "owner";
  const [s, setS] = useState<Record<string, string> | null>(null);
  const [saved, setSaved] = useState("");
  const [demoMsg, setDemoMsg] = useState("");

  useEffect(() => { if (owner) void api<Record<string, string>>("/api/settings").then(setS); }, [owner]);

  const save = async () => {
    const r = await api<Record<string, string>>("/api/settings", { method: "PATCH", body: s });
    setS(r);
    setSaved("Save ho gaya");
    setTimeout(() => setSaved(""), 2000);
  };
  const demo = async (body: object, label: string) => {
    const r = await api<{ offset_days: number; jobs: { created: string[]; overdue: number[] } }>("/api/demo", { body });
    setDemoMsg(`${label}. Clock: +${r.offset_days} din. ${r.jobs.created.length ? `Naye bills: ${r.jobs.created.join(", ")}. ` : ""}${r.jobs.overdue.length ? `${r.jobs.overdue.length} bill overdue hue.` : ""}`);
  };

  const feature = (on: boolean, label: string, off: string) => (
    <div className="flex items-start gap-2 py-1.5 text-sm">
      {on ? <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-ok" /> : <Circle size={17} className="mt-0.5 shrink-0 text-muted" />}
      <div><div className="font-semibold">{label}</div>{!on ? <div className="text-xs text-muted">{off}</div> : null}</div>
    </div>
  );

  return (
    <div>
      <PageHeader title={owner ? "More" : "Profile"} />
      <div className="px-4 pt-3">
        <Card className="flex items-center gap-3">
          <Avatar name={me.user.name} size={46} />
          <div className="flex-1">
            <div className="font-semibold">{me.user.name}</div>
            <div className="text-xs capitalize text-muted">{me.user.role} · {me.shop.name}</div>
          </div>
          <Button size="sm" variant="outline" onClick={async () => { await api("/api/logout", { method: "POST" }); location.href = "/login"; }}><LogOut size={14} /> Logout</Button>
        </Card>

        <SectionTitle>Wispr Flow</SectionTitle>
        <Card className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand text-white"><Mic size={19} /></span>
          <div className="flex-1 text-sm">Aapki awaaz ko text Wispr Flow banata hai. Naye customer jode? Naam phir se Flow ki dictionary mein daalo.</div>
          <Link href="/onboarding"><Button size="sm" variant="soft">Setup</Button></Link>
        </Card>

        {owner ? (
          <>
            <SectionTitle>Dukaan</SectionTitle>
            {s ? (
              <Card className="space-y-2">
                <div><Label>Dukaan ka naam</Label><Input value={s.shop_name} onChange={(e) => setS({ ...s, shop_name: e.target.value })} /></div>
                <div><Label>UPI ID (QR isi pe banta hai)</Label><Input value={s.merchant_upi} onChange={(e) => setS({ ...s, merchant_upi: e.target.value })} /></div>
                <div className="grid grid-cols-3 gap-2">
                  <div><Label>Staff udhaar limit ₹</Label><Input value={String(Number(s.staff_udhaar_limit_paise) / 100)} onChange={(e) => setS({ ...s, staff_udhaar_limit_paise: String(Number(e.target.value.replace(/\D/g, "")) * 100) })} inputMode="numeric" /></div>
                  <div><Label>Call kab se</Label><Input value={s.call_start_hour} onChange={(e) => setS({ ...s, call_start_hour: e.target.value.replace(/\D/g, "") })} inputMode="numeric" /></div>
                  <div><Label>Call kab tak</Label><Input value={s.call_end_hour} onChange={(e) => setS({ ...s, call_end_hour: e.target.value.replace(/\D/g, "") })} inputMode="numeric" /></div>
                </div>
                <div className="flex items-center gap-2"><Button size="sm" onClick={save}>Save</Button><span className="text-xs text-ok">{saved}</span></div>
              </Card>
            ) : null}

            <SectionTitle>Staff</SectionTitle>
            <Card className="text-sm">
              <div className="flex items-center justify-between py-1"><span>Raju</span><Badge>PIN 1111</Badge></div>
              <div className="flex items-center justify-between py-1"><span>Meena</span><Badge>PIN 2222</Badge></div>
              <div className="mt-2 text-xs text-muted">Staff bill, udhaar aur payment likh sakte hain. Total sale, calls, supplier order aur limit sirf aap. Limit se zyada udhaar aapke “haan” ke baad hi likha jata hai. Har entry pe likha hota hai kisne likha.</div>
            </Card>

            <SectionTitle>Kya chal raha hai</SectionTitle>
            <Card>
              {feature(me.features.ai, "AI samajh (Claude)", "ANTHROPIC_API_KEY set nahi hai. Basic mode chal raha hai: Hindi/Hinglish/English ke aam vaakya samajhta hai.")}
              {feature(me.features.voice, "Bolkar jawab (Sarvam voice)", "SARVAM_API_KEY set nahi hai. Browser ki awaaz use ho rahi hai.")}
              {feature(me.features.real_customer_calls, "Asli customer calls (Sarvam + Twilio)", "Call keys set nahi hain. Demo calls chal rahe hain (screen pe dikhte hain, phone nahi bajta).")}
              {feature(me.features.real_supplier_calls, "Asli supplier calls", "Supplier agent set nahi hai. Demo quotes aa rahe hain.")}
              {feature(me.features.email, "Email (Resend)", "RESEND_API_KEY set nahi hai. Bills WhatsApp pe jaate hain.")}
            </Card>

            <SectionTitle>Demo controls</SectionTitle>
            <Card className="space-y-2">
              <div className="text-xs text-muted">Recurring bills aur overdue reminder dikhane ke liye dukaan ki ghadi aage karo.</div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => demo({ action: "clock", days: 1 }, "+1 din")}><Clock size={14} /> +1 din</Button>
                <Button size="sm" variant="outline" onClick={() => demo({ action: "clock", days: 7 }, "+7 din")}><Clock size={14} /> +7 din</Button>
                <Button size="sm" variant="ghost" onClick={() => demo({ action: "clock_reset" }, "Clock reset")}>Clock reset</Button>
              </div>
              <Button size="sm" variant="danger" onClick={() => { if (confirm("Saara demo data dobara load karein?")) void demo({ action: "reset" }, "Demo data reset"); }}><RotateCcw size={14} /> Demo data reset</Button>
              {demoMsg ? <div className="text-xs text-brand-ink">{demoMsg}</div> : null}
            </Card>
          </>
        ) : null}
        <div className="py-6 text-center text-[11px] text-muted">Hisaab Bolo · voice-first app for small shops · built with Wispr Flow</div>
      </div>
    </div>
  );
}
