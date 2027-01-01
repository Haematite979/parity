import { redirect } from "next/navigation";
import Link from "next/link";
import { getSessionUserFromHeaders } from "@/lib/auth";
import ParityMark from "@/components/ParityMark";

// Session-dependent redirect logic: never prerender.
export const dynamic = "force-dynamic";

export default async function Home() {
  const session = await getSessionUserFromHeaders();
  if (session) redirect("/dashboard");

  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col items-center justify-center px-6 text-center">
      <ParityMark size={56} state="idle" style={{ color: "#5eead4", marginBottom: 20 }} />
      <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-sky-400">
        Live debate · AI fact-checked
      </p>
      <h1 className="text-5xl font-bold tracking-tight sm:text-6xl">Parity</h1>
      <p className="mt-4 max-w-xl text-balance text-lg text-slate-400">
        Two people argue. Every claim gets fact-checked against the web —
        verified, needs context, or contradicted — with sources. Logic is
        scored, fallacies get named. 100 points. Winner takes the room.
      </p>
      <div className="mt-10 flex flex-col gap-3 sm:flex-row">
        <Link
          href="/signup"
          className="rounded-xl bg-sky-500 px-8 py-3 font-semibold text-slate-950 transition hover:bg-sky-400"
        >
          Create an account
        </Link>
        <Link
          href="/login"
          className="rounded-xl border border-slate-700 px-8 py-3 font-semibold text-slate-200 transition hover:border-slate-500"
        >
          Log in
        </Link>
      </div>
      <p className="mt-12 text-sm text-slate-500">
        Facts 50 · Logic 50 · Draws allowed
      </p>
    </main>
  );
}
