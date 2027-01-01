import * as React from "react";
import Link from "next/link";
import ParityMark from "@/components/ParityMark";

/** Spotify-style form control: 48px high, 4px corners, inset 1px line that
 *  brightens to white on hover and thickens to 2px on focus. */
export const authInputClass =
  "block h-12 w-full rounded-[4px] bg-[#121212] px-3 text-base text-white shadow-[inset_0_0_0_1px_#7c7c7c] transition-shadow duration-100 outline-none placeholder:text-[#b3b3b3] hover:shadow-[inset_0_0_0_1px_#ffffff] focus:shadow-[inset_0_0_0_2px_#ffffff]";

export function AuthField({
  id,
  label,
  ...inputProps
}: { id: string; label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-sm font-bold leading-none text-white">
        {label}
      </label>
      <input id={id} {...inputProps} className={authInputClass} />
    </div>
  );
}

/**
 * Centered single-column auth layout in the Spotify signup style:
 * black canvas, centered wordmark, large balanced headline, 372px column.
 */
export default function AuthShell({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <main className="auth-shell flex min-h-dvh flex-col overflow-auto bg-[#121212] pt-12 text-white">
      <header className="flex min-h-9 items-center justify-center px-6 pb-1">
        <Link
          href="/"
          aria-label="Parity home"
          className="flex items-center gap-2 rounded-md text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
        >
          <ParityMark size={32} decorative style={{ color: "#ffffff" }} />
          <span className="text-2xl font-extrabold leading-none tracking-[-0.02em]">Parity</span>
        </Link>
      </header>

      <section className="flex w-full flex-1 justify-center">
        <div className="flex w-full flex-col px-6 pb-10 sm:w-[372px] sm:shrink-0">
          <h1 className="mt-10 text-center text-[2rem] font-extrabold leading-[1.08] tracking-[-0.03em] text-balance sm:text-[3rem]">
            {title}
          </h1>
          {children}
        </div>
      </section>
    </main>
  );
}
