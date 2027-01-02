"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import AuthShell, { AuthField } from "@/components/AuthShell";
import SocialAuthButtons from "@/components/SocialAuthButtons";
import { errorClass, primaryButtonClass } from "@/components/ui";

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
    <AuthShell title="Log in to parity">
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
          <p role="alert" className={errorClass}>
            {error}
          </p>
        )}
        <button type="submit" disabled={busy} className={`${primaryButtonClass} w-full`}>
          {busy ? "Logging in…" : "Log in"}
        </button>
      </form>

      <p className="mt-4 text-center font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">or</p>

      <div className="mt-4">
        <SocialAuthButtons action="Log in" />
      </div>

      <p className="mt-10 text-center text-[15px] text-[var(--text-secondary)]">
        Need an account?{" "}
        <Link
          href="/signup"
          className="rounded-sm text-[var(--text-primary)] underline decoration-1 underline-offset-2 hover:decoration-2"
        >
          Sign up
        </Link>
      </p>
    </AuthShell>
  );
}
