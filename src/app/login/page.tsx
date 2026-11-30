"use client";

import clsx from "clsx";
import { useEffect, useState } from "react";
import { Delete } from "lucide-react";
import { api } from "@/lib/client";
import { Avatar } from "@/components/ui";

interface U { id: number; name: string; role: string }

const DEMO_PINS: Record<number, string> = { 1: "1234", 2: "1111", 3: "2222" };

export default function LoginPage() {
  const [shop, setShop] = useState("");
  const [users, setUsers] = useState<U[]>([]);
  const [sel, setSel] = useState<U | null>(null);
  const [pin, setPin] = useState("");
  const [err, setErr] = useState("");

  useEffect(() => {
    void api<{ shop: string; users: U[] }>("/api/users").then((d) => { setShop(d.shop); setUsers(d.users); setSel(d.users[0] ?? null); });
  }, []);

  useEffect(() => {
    if (pin.length !== 4 || !sel) return;
    api("/api/login", { body: { user_id: sel.id, pin } })
      .then(() => { location.href = "/"; })
      .catch((e) => { setErr((e as Error).message); setPin(""); });
  }, [pin, sel]);

  const key = (k: string) => { setErr(""); setPin((p) => (k === "del" ? p.slice(0, -1) : p.length < 4 ? p + k : p)); };

  return (
    <div className="flex flex-1 flex-col bg-paper px-6 pb-8 pt-10">
      <div className="flex items-center gap-2">
        <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-brand text-lg font-black text-white">ह</span>
        <div>
          <div className="text-lg font-black leading-tight">Hisaab Bolo</div>
          <div className="text-xs text-muted">{shop}</div>
        </div>
      </div>
      <h1 className="mt-8 text-2xl font-bold">Kaun login kar raha hai?</h1>
      <div className="mt-4 flex gap-3">
        {users.map((u) => (
          <button key={u.id} onClick={() => { setSel(u); setPin(""); setErr(""); }} className={clsx("flex flex-1 flex-col items-center gap-1.5 rounded-2xl border p-3", sel?.id === u.id ? "border-brand bg-brand-soft" : "border-line")}>
            <Avatar name={u.name} size={44} />
            <span className="text-sm font-semibold">{u.name.split(" ")[0]}</span>
            <span className="text-[11px] capitalize text-muted">{u.role}</span>
          </button>
        ))}
      </div>
      <div className="mt-8 flex justify-center gap-4">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={clsx("h-3.5 w-3.5 rounded-full", i < pin.length ? "bg-brand" : "bg-line")} />
        ))}
      </div>
      <div className="mt-2 h-5 text-center text-sm text-danger">{err}</div>
      <div className="mt-2 grid grid-cols-3 gap-3">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "del"].map((k, i) =>
          k === "" ? <span key={i} /> : (
            <button key={i} onClick={() => key(k)} className="flex h-14 items-center justify-center rounded-2xl bg-bg text-xl font-semibold active:bg-line">
              {k === "del" ? <Delete size={22} /> : k}
            </button>
          ),
        )}
      </div>
      {sel ? <div className="mt-6 text-center text-xs text-muted">Demo PIN for {sel.name.split(" ")[0]}: <span className="font-mono font-semibold text-ink">{DEMO_PINS[sel.id]}</span></div> : null}
    </div>
  );
}
