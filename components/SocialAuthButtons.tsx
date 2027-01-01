"use client";

import { useEffect, useState } from "react";

type Provider = "google" | "apple";

const PROVIDERS: Provider[] = ["google", "apple"];

const PROVIDER_LABEL: Record<Provider, string> = { google: "Google", apple: "Apple" };

/** Turn better-auth's ?error=<code> callback redirect into a short message. */
function callbackErrorMessage(code: string, providerLabel: string | null): string {
  const who = providerLabel ?? "Social";
  switch (code) {
    case "access_denied":
      return `${who} sign-in was cancelled.`;
    case "account_not_linked":
    case "unable_to_link_account":
    case "account_already_linked_to_different_user":
    case "email_does_not_match":
      return `An account with this email already exists. Log in with your email and password, or use a different ${who} account.`;
    case "email_not_verified":
    case "email_not_found":
      return `${who} did not share a verified email address. Try another account.`;
    default:
      return `Could not finish ${who} sign-in. Try again.`;
  }
}

function GoogleIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 25 24" fill="none" aria-hidden="true" className="block">
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M22.1 12.2272C22.1 11.5182 22.0364 10.8363 21.9182 10.1818H12.5V14.05H17.8818C17.65 15.3 16.9455 16.3591 15.8864 17.0682V19.5772H19.1182C21.0091 17.8363 22.1 15.2727 22.1 12.2272Z"
        fill="#4285F4"
      />
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12.4998 21.9999C15.1998 21.9999 17.4635 21.1045 19.118 19.5772L15.8862 17.0681C14.9907 17.6681 13.8453 18.0227 12.4998 18.0227C9.89529 18.0227 7.69075 16.2636 6.90439 13.8999H3.56348V16.4908C5.20893 19.759 8.59075 21.9999 12.4998 21.9999Z"
        fill="#34A853"
      />
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M6.90455 13.9C6.70455 13.3 6.59091 12.6591 6.59091 12C6.59091 11.3409 6.70455 10.7 6.90455 10.1V7.50909H3.56364C2.88636 8.85909 2.5 10.3864 2.5 12C2.5 13.6136 2.88636 15.1409 3.56364 16.4909L6.90455 13.9Z"
        fill="#FBBC05"
      />
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12.4998 5.97727C13.968 5.97727 15.2862 6.48182 16.3226 7.47273L19.1907 4.60455C17.4589 2.99091 15.1953 2 12.4998 2C8.59075 2 5.20893 4.24091 3.56348 7.50909L6.90439 10.1C7.69075 7.73636 9.89529 5.97727 12.4998 5.97727Z"
        fill="#EA4335"
      />
    </svg>
  );
}

function AppleIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="-translate-y-px">
      <path
        d="M15.195 4.513C15.873 3.69 16.351 2.567 16.351 1.433C16.351 1.278 16.341 1.123 16.318 1C15.206 1.044 13.872 1.734 13.083 2.668C12.449 3.379 11.871 4.513 11.871 5.647C11.871 5.825 11.905 5.991 11.916 6.047C11.982 6.058 12.094 6.08 12.216 6.08C13.206 6.08 14.45 5.413 15.195 4.513ZM15.973 6.313C14.317 6.313 12.961 7.325 12.093 7.325C11.171 7.325 9.97 6.38 8.525 6.38C5.779 6.38 3 8.648 3 12.918C3 15.586 4.023 18.398 5.301 20.211C6.391 21.744 7.347 23 8.725 23C10.081 23 10.682 22.1 12.371 22.1C14.083 22.1 14.472 22.978 15.973 22.978C17.463 22.978 18.453 21.61 19.397 20.265C20.442 18.72 20.887 17.219 20.897 17.142C20.809 17.119 17.963 15.952 17.963 12.695C17.963 9.871 20.198 8.604 20.331 8.504C18.852 6.381 16.596 6.314 15.973 6.314V6.313Z"
        fill="#ffffff"
      />
    </svg>
  );
}

const ICONS: Record<Provider, React.ReactNode> = { google: <GoogleIcon />, apple: <AppleIcon /> };

const socialButtonClass =
  "relative flex h-12 w-full items-center justify-center rounded-full border border-[#7c7c7c] px-6 text-base font-bold text-white transition-colors duration-100 hover:border-white active:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-wait disabled:opacity-70";

/**
 * Google and Apple pill buttons backed by better-auth's social sign-in.
 * A provider is enabled when its credentials are set in the environment; when
 * it is not, the click shows a short message instead of sending the user away.
 */
export default function SocialAuthButtons({ action }: { action: "Sign up" | "Log in" }) {
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<Provider | null>(null);

  // Show callback errors (?error=...&oauth=...) once, then clean the URL.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const error = params.get("error");
    if (!error) return;
    const oauth = params.get("oauth");
    const label = oauth === "google" || oauth === "apple" ? PROVIDER_LABEL[oauth] : null;
    setNotice(callbackErrorMessage(error, label));
    params.delete("error");
    params.delete("error_description");
    params.delete("oauth");
    const qs = params.toString();
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`
    );
  }, []);

  async function start(provider: Provider) {
    if (busy) return;
    setBusy(provider);
    setNotice(null);
    const label = PROVIDER_LABEL[provider];
    const actionWord = action === "Sign up" ? "sign-up" : "log-in";
    try {
      const res = await fetch("/api/auth/sign-in/social", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          provider,
          callbackURL: "/dashboard",
          errorCallbackURL: `${window.location.pathname}?oauth=${provider}`,
        }),
      });
      const data = (await res.json().catch(() => null)) as { url?: string; code?: string } | null;
      if (res.ok && data?.url) {
        window.location.assign(data.url);
        return;
      }
      if (
        res.status === 404 ||
        data?.code === "PROVIDER_NOT_FOUND" ||
        data?.code === "oauth_provider_not_found"
      ) {
        setNotice(`${label} ${actionWord} isn't set up yet. Use your email and password instead.`);
        return;
      }
      setNotice(`Could not start ${label} ${actionWord}. Try again.`);
    } catch {
      setNotice(`Could not reach ${label}. Check your connection and try again.`);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <div className="space-y-2">
        {PROVIDERS.map((provider) => (
          <button
            key={provider}
            type="button"
            onClick={() => start(provider)}
            disabled={busy !== null}
            className={socialButtonClass}
          >
            <span className="pointer-events-none absolute left-5 flex size-6 items-center justify-center">
              {ICONS[provider]}
            </span>
            {action} with {PROVIDER_LABEL[provider]}
          </button>
        ))}
      </div>
      <p role="status" aria-live="polite" className="mt-3 text-center text-sm text-[#b3b3b3]">
        {notice}
      </p>
    </div>
  );
}
