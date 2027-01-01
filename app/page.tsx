import { redirect } from "next/navigation";
import Link from "next/link";
import { getSessionUserFromHeaders } from "@/lib/auth";
import AuthShell from "@/components/AuthShell";

// Session-dependent redirect logic: never prerender.
export const dynamic = "force-dynamic";

const primaryButtonClass =
  "flex h-12 items-center justify-center rounded-full bg-[#1ed760] px-6 text-base font-bold text-black transition-colors duration-100 hover:bg-[#3be477] active:bg-[#1abc54] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

const secondaryButtonClass =
  "flex h-12 items-center justify-center rounded-full border border-[#7c7c7c] px-6 text-base font-bold text-white transition-colors duration-100 hover:border-white active:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

export default async function Home() {
  const session = await getSessionUserFromHeaders();
  if (session) redirect("/dashboard");

  return (
    <AuthShell title="Live debate, fact‑checked.">
      <p className="mt-5 text-center text-base leading-relaxed text-pretty text-[#b3b3b3]">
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

      <p className="mt-8 text-center text-sm text-[#b3b3b3]">
        Facts 50 · Logic 50 · Draws allowed
      </p>
    </AuthShell>
  );
}
