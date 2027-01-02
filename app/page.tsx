import { redirect } from "next/navigation";
import Link from "next/link";
import { getSessionUserFromHeaders } from "@/lib/auth";
import AuthShell from "@/components/AuthShell";

// Session-dependent redirect logic: never prerender.
export const dynamic = "force-dynamic";

const primaryButtonClass =
  "flex h-11 items-center justify-center rounded-md bg-[var(--ink-strong)] px-6 text-[14px] font-medium text-[var(--ink-on-strong)] transition-colors duration-150 hover:opacity-90 active:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)]";

const secondaryButtonClass =
  "flex h-11 items-center justify-center rounded-md border border-[var(--border-control)] px-6 text-[14px] font-medium text-[var(--text-primary)] transition-colors duration-150 hover:border-[var(--text-primary)] hover:bg-[var(--bg-hover)] active:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)]";

export default async function Home() {
  const session = await getSessionUserFromHeaders();
  if (session) redirect("/dashboard");

  return (
    <AuthShell title="Live debate, fact‑checked.">
      <p className="mt-5 text-center text-[15px] leading-relaxed text-pretty text-[var(--text-secondary)]">
        Two people argue live. Every claim is checked against the web — verified, needs
        context, or contradicted — with sources. Logic is scored, fallacies are named.
        Winner takes the room.
      </p>

      <div className="mt-8 flex flex-col gap-3">
        <Link href="/signup" className={primaryButtonClass}>
          Sign up
        </Link>
        <Link href="/login" className={secondaryButtonClass}>
          Log in
        </Link>
      </div>

      <p className="mt-8 text-center font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
        Facts 50 · Logic 50 · Draws allowed
      </p>
    </AuthShell>
  );
}
