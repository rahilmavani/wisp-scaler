import type { Metadata, Viewport } from "next";
import "./globals.css";
import { PhoneFrame } from "@/components/phone-frame";

export const metadata: Metadata = {
  title: "Hisaab Bolo",
  description: "A voice helper for small shop owners: bills, udhaar, reminder calls and supplier rates, all by speaking.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0f6e5f",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <PhoneFrame>{children}</PhoneFrame>
      </body>
    </html>
  );
}
