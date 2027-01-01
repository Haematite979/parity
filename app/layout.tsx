import type { Metadata } from "next";
import { Figtree } from "next/font/google";
import "./globals.css";

// Figtree is the app font (stands in for the proprietary Spotify Mix).
const figtree = Figtree({ subsets: ["latin"], variable: "--font-figtree", display: "swap" });

export const metadata: Metadata = {
  title: "Parity — live debate, AI fact-checked",
  description:
    "Two people debate live. Every claim is fact-checked against the web — verified, needs context, or contradicted — with sources. Logic is scored, fallacies are named. 100 points.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={figtree.variable}>
      <body className="min-h-dvh bg-[#121212] text-white antialiased">{children}</body>
    </html>
  );
}
