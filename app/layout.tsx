import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Parity — live debate, AI fact-checked",
  description:
    "Two people debate live. Every claim is fact-checked against the web — verified, needs context, or contradicted — with sources. Logic is scored, fallacies are named. 100 points.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-dvh bg-slate-950 text-slate-100 antialiased">{children}</body>
    </html>
  );
}
