"use client";

import clsx from "clsx";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Keyboard, Mic, Send, Undo2, Volume2, VolumeX, X, MessageCircle } from "lucide-react";
import type { Turn } from "@/lib/agent";
import { api, useLiveEvents } from "@/lib/client";
import { AnswerCards } from "./answer-cards";

/**
 * The voice assistant. Speech-to-text is done by the Wispr Flow app: tapping the mic focuses a
 * hidden text field, the owner holds Flow's key and speaks, and Flow types the sentence into that
 * field. We never show the typed text; when it stops changing, it is sent, and the reply is spoken
 * aloud with a card on screen.
 */

interface Ctx {
  say: (text: string) => void;
  openTyping: () => void;
  busy: boolean;
}

const AssistantCtx = createContext<Ctx>({ say: () => {}, openTyping: () => {}, busy: false });
export const useAssistant = () => useContext(AssistantCtx);

const VOICE_LANG: Record<string, string> = { hi: "hi-IN", en: "en-IN", mr: "mr-IN", gu: "gu-IN", kn: "kn-IN", ta: "ta-IN", te: "te-IN", bn: "bn-IN", pa: "pa-IN", ml: "ml-IN", od: "or-IN" };

export function AssistantProvider({ children }: { children: React.ReactNode }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [typing, setTyping] = useState(false);
  const [flowText, setFlowText] = useState("");
  const [typed, setTyped] = useState("");
  const [muted, setMuted] = useState(false);
  const [level, setLevel] = useState(0);
  const [undoLeft, setUndoLeft] = useState(0);
  const hidden = useRef<HTMLTextAreaElement>(null);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const raf = useRef<number | null>(null);
  const watched = useRef<Set<number>>(new Set());
  const lastLang = useRef<string>("hi");
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Read the saved mute setting once on mount (localStorage is only available in the browser).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    try { setMuted(localStorage.getItem("hb_muted") === "1"); } catch { /* private mode */ }
  }, []);

  const stopMeter = useCallback(() => {
    if (raf.current) cancelAnimationFrame(raf.current);
    raf.current = null;
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    setLevel(0);
  }, []);

  const startMeter = useCallback(async () => {
    // The pulse follows the owner's voice. Wispr Flow does the listening; this only reads volume.
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.current = s;
      const ctx = new AudioContext();
      const src = ctx.createMediaStreamSource(s);
      const an = ctx.createAnalyser();
      an.fftSize = 512;
      src.connect(an);
      const buf = new Uint8Array(an.fftSize);
      const loop = () => {
        an.getByteTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += ((v - 128) / 128) ** 2;
        setLevel(Math.min(1, Math.sqrt(sum / buf.length) * 6));
        raf.current = requestAnimationFrame(loop);
      };
      loop();
    } catch {
      setLevel(0); // no permission: the button still pulses on its own
    }
  }, []);

  const speak = useCallback(async (t: Turn) => {
    if (muted || !t.speech) return;
    audio.current?.pause();
    window.speechSynthesis?.cancel();
    try {
      const res = await fetch("/api/tts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: t.speech, lang: t.lang }) });
      if (res.status === 200) {
        const blob = await res.blob();
        const a = new Audio(URL.createObjectURL(blob));
        audio.current = a;
        await a.play();
        return;
      }
    } catch { /* fall back to the browser voice */ }
    if (!("speechSynthesis" in window)) return;
    const u = new SpeechSynthesisUtterance(t.speech);
    u.lang = VOICE_LANG[t.lang] ?? "hi-IN";
    const v = window.speechSynthesis.getVoices().find((x) => x.lang === u.lang) ?? window.speechSynthesis.getVoices().find((x) => x.lang.startsWith(u.lang.slice(0, 2)));
    if (v) u.voice = v;
    u.rate = 1.02;
    window.speechSynthesis.speak(u);
  }, [muted]);

  const push = useCallback((t: Turn) => {
    lastLang.current = t.lang;
    setTurns((prev) => [...prev.slice(-7), t]);
    setOpen(true);
    void speak(t);
    if (t.watch_quotes) watched.current.add(t.watch_quotes);
    if (t.undo) setUndoLeft(10);
    if (t.open_url) {
      // WhatsApp opens on the owner's phone with the message filled in.
      const w = window.open(t.open_url, "_blank", "noopener");
      if (!w) console.info("popup blocked; the button in the reply opens WhatsApp");
    }
  }, [speak]);

  const say = useCallback(async (text: string) => {
    const clean = text.trim();
    if (!clean || busy) return;
    setBusy(true);
    setOpen(true);
    setListening(false);
    stopMeter();
    try {
      push(await api<Turn>("/api/agent", { body: { text: clean } }));
    } catch (e) {
      push({ id: crypto.randomUUID(), lang: "hi", display: (e as Error).message, speech: "", cards: [], engine: "basic" });
    } finally {
      setBusy(false);
    }
  }, [busy, push, stopMeter]);

  // Supplier quote rounds finish in the background; speak the comparison when they do.
  useLiveEvents((e) => {
    if (e.type === "quotes" && e.status === "done" && e.requestId && watched.current.has(e.requestId)) {
      watched.current.delete(e.requestId);
      void api<Turn>("/api/agent/quotes-summary", { body: { request_id: e.requestId, lang: lastLang.current } }).then(push).catch(() => {});
    }
  });

  useEffect(() => {
    if (undoLeft <= 0) return;
    const t = setTimeout(() => setUndoLeft((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [undoLeft]);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [turns, busy]);

  // Keep the hidden field focused while the conversation is open, so the owner can answer
  // "haan" with Flow without tapping anything.
  useEffect(() => {
    if ((open || listening) && !typing) hidden.current?.focus({ preventScroll: true });
  }, [open, listening, typing, turns]);

  const onHiddenInput = () => {
    const el = hidden.current;
    if (!el) return;
    setFlowText(el.value);
    if (debounce.current) clearTimeout(debounce.current);
    debounce.current = setTimeout(() => {
      const v = el.value;
      el.value = "";
      setFlowText("");
      if (v.trim()) { setListening(false); stopMeter(); void say(v); }
    }, 1000);
  };

  const tapMic = () => {
    if (busy) return;
    window.speechSynthesis?.cancel();
    audio.current?.pause();
    if (listening) {
      const v = hidden.current?.value ?? "";
      if (v.trim()) { hidden.current!.value = ""; void say(v); }
      setFlowText("");
      setListening(false);
      stopMeter();
      return;
    }
    setTyping(false);
    setListening(true);
    hidden.current?.focus({ preventScroll: true });
    void startMeter();
  };

  const toggleMute = () => {
    const m = !muted;
    setMuted(m);
    try { localStorage.setItem("hb_muted", m ? "1" : "0"); } catch { /* ignore */ }
    if (m) { window.speechSynthesis?.cancel(); audio.current?.pause(); }
  };

  const latest = turns[turns.length - 1];
  const undo = async () => {
    if (!latest?.undo) return;
    await api("/api/agent/undo", { body: { action_id: latest.undo.action_id } });
    setUndoLeft(0);
    void say("galat hai");
  };

  const scale = 1 + level * 0.35;

  return (
    <AssistantCtx.Provider value={{ say, openTyping: () => { setOpen(true); setTyping(true); }, busy }}>
      {children}

      {/* Wispr Flow types here. Transparent rather than hidden, so it can hold focus. */}
      <textarea
        ref={hidden}
        aria-label="Voice input (Wispr Flow types here)"
        onInput={onHiddenInput}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            const v = hidden.current!.value;
            hidden.current!.value = "";
            if (debounce.current) clearTimeout(debounce.current);
            void say(v);
          }
          if (e.key === "Escape") { setListening(false); stopMeter(); }
        }}
        className="pointer-events-none absolute bottom-0 left-0 h-px w-px resize-none opacity-0"
        autoComplete="off"
        spellCheck={false}
      />

      {/* Conversation sheet */}
      {open ? (
        <div className="absolute inset-x-0 bottom-0 top-16 z-30 flex flex-col">
          <div className="absolute inset-0 -top-16 bg-ink/25" onClick={() => setOpen(false)} />
          <div className="sheet-up relative mt-auto flex max-h-full flex-col rounded-t-3xl bg-bg shadow-[0_-10px_40px_rgba(0,0,0,0.18)]">
            <div className="flex items-center gap-2 px-4 pb-1 pt-3">
              <div className="mx-auto h-1 w-10 rounded-full bg-line" />
            </div>
            <div className="flex items-center px-4 pb-2">
              <MessageCircle size={16} className="text-brand" />
              <span className="ml-1.5 text-sm font-bold">Hisaab</span>
              <span className="ml-2 text-[11px] text-muted">{latest?.engine === "claude" ? "AI" : "basic mode"}</span>
              <div className="ml-auto flex items-center gap-1">
                <button onClick={toggleMute} className="rounded-full p-2 text-muted hover:bg-paper" aria-label={muted ? "Unmute" : "Mute"}>
                  {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
                </button>
                <button onClick={() => setTyping((t) => !t)} className={clsx("rounded-full p-2 hover:bg-paper", typing ? "text-brand" : "text-muted")} aria-label="Type instead">
                  <Keyboard size={18} />
                </button>
                <button onClick={() => { setOpen(false); setTyping(false); }} className="rounded-full p-2 text-muted hover:bg-paper" aria-label="Close"><X size={18} /></button>
              </div>
            </div>
            <div ref={scroller} className="no-scrollbar min-h-0 flex-1 space-y-3 overflow-y-auto px-4 pb-40">
              {turns.length === 0 && !busy ? (
                <div className="rounded-2xl bg-paper p-4 text-sm text-muted">Tap the mic and speak with Wispr Flow. Try saying: “Aaj kitna aaya?”</div>
              ) : null}
              {turns.map((t, i) => {
                const isLast = i === turns.length - 1;
                return (
                  <div key={t.id} className={clsx("rise", !isLast && "opacity-60")}>
                    <div className="rounded-2xl rounded-tl-md bg-paper px-3.5 py-2.5 text-[15px] leading-snug shadow-sm">{t.display}</div>
                    {t.cards.length ? <AnswerCards cards={t.cards} onSay={(p) => void say(p)} /> : null}
                    {isLast && t.confirm && !busy ? (
                      <div className="mt-2 flex gap-2 pr-[76px]">
                        <button onClick={() => void say(t.confirm!.yes === "Yes" ? "yes" : "haan")} className="h-11 flex-1 rounded-xl bg-brand text-[15px] font-bold text-white active:scale-[0.98]">{t.confirm.yes}</button>
                        <button onClick={() => void say(t.confirm!.no === "No" ? "no" : "nahi")} className="h-11 flex-1 rounded-xl border border-line bg-paper text-[15px] font-bold active:scale-[0.98]">{t.confirm.no}</button>
                      </div>
                    ) : null}
                    {isLast && t.choices?.length && !busy ? (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {t.choices.map((c) => (
                          <button key={c.value} onClick={() => void say(c.value)} className="h-10 rounded-xl border border-brand/40 bg-paper px-4 text-sm font-semibold text-brand-ink">{c.label}</button>
                        ))}
                      </div>
                    ) : null}
                    {isLast && t.open_url ? (
                      <a href={t.open_url} target="_blank" rel="noreferrer" className="mt-2 inline-flex h-9 items-center rounded-xl bg-[#25D366] px-3 text-sm font-semibold text-white">Open WhatsApp</a>
                    ) : null}
                    {isLast && t.undo && undoLeft > 0 ? (
                      <button onClick={undo} className="ml-2 mt-2 inline-flex h-9 items-center gap-1 rounded-xl border border-line bg-paper px-3 text-sm font-semibold">
                        <Undo2 size={14} /> Undo ({undoLeft}s)
                      </button>
                    ) : null}
                  </div>
                );
              })}
              {busy ? (
                <div className="flex w-16 items-center justify-center gap-1 rounded-2xl bg-paper px-3 py-3 text-muted shadow-sm">
                  <span className="dot h-1.5 w-1.5 rounded-full bg-current" /><span className="dot h-1.5 w-1.5 rounded-full bg-current" /><span className="dot h-1.5 w-1.5 rounded-full bg-current" />
                </div>
              ) : null}
            </div>
            {typing ? (
              <form
                onSubmit={(e) => { e.preventDefault(); const v = typed; setTyped(""); void say(v); }}
                className="absolute inset-x-0 bottom-0 flex gap-2 border-t border-line bg-paper p-3 pr-[84px]"
              >
                <input
                  autoFocus
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  placeholder="Type here, e.g. Ramesh ko 200 udhaar"
                  className="h-11 min-w-0 flex-1 rounded-xl border border-line bg-bg px-3 text-[15px] outline-none focus:border-brand"
                />
                <button className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand text-white" aria-label="Send"><Send size={18} /></button>
              </form>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Wispr Flow box: what Flow is typing, sent a second after it stops */}
      {listening ? (
        <div className="rise absolute inset-x-4 bottom-[156px] z-40 rounded-2xl bg-ink p-3.5 text-white shadow-xl">
          <div className="flex items-center gap-2 text-[12px] font-semibold text-white/70">
            <span className="h-2 w-2 animate-pulse rounded-full bg-accent" /> Wispr Flow is listening
            <button onClick={() => { setListening(false); stopMeter(); setOpen(true); setTyping(true); }} className="ml-auto font-normal underline">Type instead</button>
          </div>
          <div className="mt-1.5 min-h-[24px] text-[16px] leading-snug">
            {flowText || <span className="text-white/50">Hold fn and speak…</span>}
          </div>
        </div>
      ) : null}

      {/* Floating mic */}
      <button
        onClick={tapMic}
        aria-label={listening ? "Stop" : "Speak"}
        className={clsx(
          "absolute bottom-[84px] right-4 z-40 flex h-[60px] w-[60px] items-center justify-center rounded-full text-white shadow-[0_10px_24px_-6px_rgba(15,110,95,0.7)] transition-colors",
          listening ? "bg-accent" : busy ? "bg-brand-ink" : "bg-brand",
        )}
      >
        {listening ? (
          <>
            <span className="pulse-ring absolute inset-0 rounded-full bg-accent" />
            <span className="absolute inset-0 rounded-full bg-accent/40 transition-transform duration-75" style={{ transform: `scale(${scale + 0.15})` }} />
          </>
        ) : null}
        {busy ? (
          <span className="flex gap-0.5"><span className="dot h-1.5 w-1.5 rounded-full bg-white" /><span className="dot h-1.5 w-1.5 rounded-full bg-white" /><span className="dot h-1.5 w-1.5 rounded-full bg-white" /></span>
        ) : (
          <Mic size={26} className="relative" />
        )}
      </button>
    </AssistantCtx.Provider>
  );
}
