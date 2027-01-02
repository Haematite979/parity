import * as React from "react";
import Link from "next/link";
import ParityMark from "@/components/ParityMark";
import { inputClass } from "@/components/ui";

/** Monochrome form control: 44px high, 6px corners, 1px control border. */
export const authInputClass = `${inputClass} h-11`;

export function AuthField({
  id,
  label,
  ...inputProps
}: { id: string; label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div>
      <label
        htmlFor={id}
        className="mb-2 block font-mono text-[11px] font-medium uppercase tracking-[0.04em] text-[var(--text-muted)]"
      >
        {label}
      </label>
      <input id={id} {...inputProps} className={authInputClass} />
    </div>
  );
}

/**
 * Centered single-column auth layout in the Monochrome-First style:
 * black-first canvas, centered lowercase wordmark, strict typography, 372px column.
 */
export default function AuthShell({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <main className="auth-shell flex min-h-dvh flex-col overflow-auto bg-[var(--bg-canvas)] pt-12 text-[var(--text-primary)]">
      <header className="flex min-h-9 items-center justify-center px-6 pb-1">
        <Link
          href="/"
          aria-label="parity home"
          className="flex items-center gap-2 rounded-md text-[var(--text-primary)]"
        >
          <ParityMark size={20} decorative />
          <span className="text-[18px] font-semibold leading-none tracking-[-0.03em]">
            parity
          </span>
        </Link>
      </header>

      <section className="flex w-full flex-1 justify-center">
        <div className="flex w-full flex-col px-6 pb-10 sm:w-[372px] sm:shrink-0">
          <h1 className="mt-10 text-center text-[2rem] font-semibold leading-[1.08] tracking-[-0.03em] text-balance sm:text-[2.75rem]">
            {title}
          </h1>
          {children}
        </div>
      </section>
    </main>
  );
}
