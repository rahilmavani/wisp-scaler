"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";

export function Qr({ value, size = 168 }: { value: string; size?: number }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    QRCode.toDataURL(value, { margin: 1, width: size * 2, color: { dark: "#1f2421", light: "#ffffff" } }).then(setSrc).catch(() => setSrc(null));
  }, [value, size]);
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} width={size} height={size} alt="UPI QR code" className="rounded-xl border border-line bg-white p-1.5" />
  ) : (
    <div style={{ width: size, height: size }} className="rounded-xl bg-bg" />
  );
}
