"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import AuthShell, { AuthField } from "@/components/AuthShell";
import SocialAuthButtons from "@/components/SocialAuthButtons";
import { errorClass, primaryButtonClass } from "@/components/ui";

export default function SignupPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/sign-up/email", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password, name: username, username }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { message?: string };
        setError(data.message ?? `Sign up failed (${res.status})`);
        return;
      }
      router.push("/dashboard");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell title="Sign up to start debating">
      <form onSubmit={submit} className="mt-6 space-y-4">
        <AuthField
          id="username"
          name="username"
          label="Username"
          required
          minLength={3}
          maxLength={24}
          pattern="[a-z0-9_]+"
          title="3-24 characters: a-z, 0-9, underscore"
          placeholder="3–24 letters, numbers, underscores"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          value={username}
          onChange={(e) => setUsername(e.target.value.toLowerCase())}
        />
        <AuthField
          id="email"
          name="email"
          type="email"
          label="Email address"
          required
          placeholder="name@domain.com"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <AuthField
          id="password"
          name="password"
          type="password"
          label="Password"
          required
          minLength={8}
          placeholder="8+ characters"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {error && (
          <p role="alert" className={errorClass}>
            {error}
          </p>
        )}
        <button type="submit" disabled={busy} className={`${primaryButtonClass} w-full`}>
          {busy ? "Signing up…" : "Sign up"}
        </button>
      </form>

      <p className="mt-4 text-center font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">or</p>

      <div className="mt-4">
        <SocialAuthButtons action="Sign up" />
      </div>

      <p className="mt-10 text-center text-[15px] text-[var(--text-secondary)]">
        Already have an account?{" "}
        <Link
          href="/login"
          className="rounded-sm text-[var(--text-primary)] underline decoration-1 underline-offset-2 hover:decoration-2"
        >
          Log in
        </Link>
      </p>
    </AuthShell>
  );
}
