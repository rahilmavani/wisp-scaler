"use client";

import { useEffect, useState } from "react";

/**
 * Hisaab Bolo is a phone app. For the laptop demo the app runs inside a phone-shaped frame; on a
 * real phone (narrow screen) the frame disappears and the app fills the screen.
 */
export function PhoneFrame({ children }: { children: React.ReactNode }) {
  const [time, setTime] = useState("");
  useEffect(() => {
    const tick = () => setTime(new Date().toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: false }));
    tick();
    const t = setInterval(tick, 15_000);
    return () => clearInterval(t);
  }, []);

  return (
    <div className="min-h-dvh w-full sm:flex sm:items-center sm:justify-center sm:py-6">
      <div className="hidden sm:flex fixed left-8 top-8 items-center gap-2 text-sm text-muted">
        <span className="inline-block h-2.5 w-2.5 rounded-full bg-brand" />
        Hisaab Bolo · phone app prototype
      </div>
      <div
        className="relative mx-auto flex h-dvh w-full flex-col overflow-hidden bg-bg sm:h-[844px] sm:max-h-[calc(100dvh-48px)] sm:w-[390px] sm:rounded-[48px] sm:border-[10px] sm:border-[#1b1d1c] sm:shadow-[0_30px_80px_-20px_rgba(0,0,0,0.45)]"
        style={{ transform: "translateZ(0)" }}
      >
        {/* Status bar (frame only) */}
        <div className="relative hidden h-11 shrink-0 items-center justify-between bg-paper px-7 text-[13px] font-semibold sm:flex">
          <span className="tabular">{time}</span>
          <span className="absolute left-1/2 top-2 h-[26px] w-[110px] -translate-x-1/2 rounded-full bg-[#1b1d1c]" />
          <span className="flex items-center gap-1.5">
            <svg width="17" height="11" viewBox="0 0 17 11" aria-hidden><rect x="0" y="7" width="3" height="4" rx="1" fill="currentColor" /><rect x="4.5" y="5" width="3" height="6" rx="1" fill="currentColor" /><rect x="9" y="2.5" width="3" height="8.5" rx="1" fill="currentColor" /><rect x="13.5" y="0" width="3" height="11" rx="1" fill="currentColor" /></svg>
            <svg width="25" height="12" viewBox="0 0 25 12" aria-hidden><rect x="0.5" y="0.5" width="21" height="11" rx="3" fill="none" stroke="currentColor" opacity="0.4" /><rect x="2" y="2" width="15" height="8" rx="1.5" fill="currentColor" /><rect x="22.5" y="4" width="2" height="4" rx="1" fill="currentColor" opacity="0.4" /></svg>
          </span>
        </div>
        <div className="relative flex min-h-0 flex-1 flex-col">{children}</div>
        {/* Home indicator (frame only) */}
        <div className="pointer-events-none absolute bottom-1.5 left-1/2 hidden h-[5px] w-[120px] -translate-x-1/2 rounded-full bg-ink/80 sm:block" />
      </div>
    </div>
  );
}
