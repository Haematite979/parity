/** Shared Monochrome-First design tokens for the signed-in app.
 *  Colors come from the CSS variables in app/globals.css. */

export const pageClass = "mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 sm:py-8";

export const cardClass =
  "rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-raised)] p-4 sm:p-6";

export const eyebrowClass =
  "font-mono text-[11px] font-medium uppercase tracking-[0.04em] text-[var(--text-muted)]";

export const headingClass =
  "text-[22px] font-semibold leading-[1.3] tracking-[-0.02em] text-[var(--text-primary)]";

export const sectionTitleClass = "text-sm font-semibold leading-[1.4] tracking-[-0.01em] text-[var(--text-primary)]";

export const mutedClass = "text-[var(--text-secondary)]";

export const faintClass = "text-[var(--text-muted)]";

export const errorClass = "text-sm text-[var(--text-primary)] underline decoration-2 underline-offset-2";

export const fieldLabelClass =
  "mb-2 block font-mono text-[11px] font-medium uppercase tracking-[0.04em] text-[var(--text-muted)]";

export const inputClass =
  "block h-11 w-full rounded-md border border-[var(--border-control)] bg-[var(--bg-canvas)] px-3 text-[15px] text-[var(--text-primary)] outline-none transition-colors duration-150 placeholder:text-[var(--text-muted)] hover:border-[var(--text-primary)] focus:border-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)] disabled:opacity-40";

export const primaryButtonClass =
  "inline-flex h-11 items-center justify-center gap-2 rounded-md bg-[var(--ink-strong)] px-5 text-[14px] font-medium text-[var(--ink-on-strong)] transition-colors duration-150 enabled:hover:opacity-90 enabled:active:opacity-80 disabled:cursor-not-allowed disabled:opacity-30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)]";

export const secondaryButtonClass =
  "inline-flex h-11 items-center justify-center gap-2 rounded-md border border-[var(--border-control)] bg-transparent px-5 text-[14px] font-medium text-[var(--text-primary)] transition-colors duration-150 enabled:hover:border-[var(--text-primary)] enabled:hover:bg-[var(--bg-hover)] enabled:active:opacity-80 disabled:cursor-not-allowed disabled:opacity-30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)]";

export const pillClass = "rounded-full border border-[var(--border-control)] px-3 py-1 font-mono text-[11px] uppercase tracking-[0.04em]";
