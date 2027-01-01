"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import AuthShell, { AuthField } from "@/components/AuthShell";
import SocialAuthButtons from "@/components/SocialAuthButtons";

const primaryButtonClass =
  "flex h-12 w-full items-center justify-center rounded-full bg-[#1ed760] px-6 text-base font-bold text-black transition-colors duration-100 enabled:hover:bg-[#3be477] enabled:active:bg-[#1abc54] disabled:opacity-30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/sign-in/email", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { message?: string };
        setError(data.message ?? `Log in failed (${res.status})`);
        return;
      }
      router.push("/dashboard");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell title="Log in to Parity">
      <form onSubmit={submit} className="mt-6 space-y-4">
        <AuthField
          id="email"
          name="email"
          type="email"
          label="Email address"
          required
          placeholder="name@domain.com"
          autoComplete="username"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <AuthField
          id="password"
          name="password"
          type="password"
          label="Password"
          required
          placeholder="Your password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {error && (
          <p role="alert" className="text-sm text-[#f15e6c]">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy} className={primaryButtonClass}>
          {busy ? "Logging in…" : "Log in"}
        </button>
      </form>

      <p className="mt-4 text-center text-base text-[#b3b3b3]">or</p>

      <div className="mt-4">
        <SocialAuthButtons action="Log in" />
      </div>

      <p className="mt-10 text-center text-base text-[#b3b3b3]">
        Need an account?{" "}
        <Link
          href="/signup"
          className="rounded-sm underline decoration-1 underline-offset-2 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          Sign up
        </Link>
      </p>
    </AuthShell>
  );
}
