"use client";

import { useRouter } from "next/navigation";

export default function SignOutButton() {
  const router = useRouter();
  return (
    <button
      onClick={async () => {
        await fetch("/api/auth/sign-out", { method: "POST" });
        router.push("/login");
      }}
      className="inline-flex h-10 shrink-0 items-center justify-center rounded-full border border-[#7c7c7c] px-5 text-sm font-bold text-white transition-colors duration-100 hover:border-white active:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
    >
      Sign out
    </button>
  );
}
