/** Shared Spotify-style design tokens for the signed-in app.
 *  Colors and control sizes match the auth pages (components/AuthShell.tsx). */

export const pageClass = "mx-auto w-full max-w-2xl px-4 py-8 sm:px-6";

export const cardClass = "rounded-2xl bg-[#181818] p-4 sm:p-6";

export const eyebrowClass =
  "text-xs font-bold uppercase tracking-[0.14em] text-[#b3b3b3]";

export const headingClass =
  "text-2xl font-extrabold leading-snug tracking-[-0.02em] text-white";

export const mutedClass = "text-[#b3b3b3]";

export const faintClass = "text-[#7c7c7c]";

export const errorClass = "text-sm text-[#f15e6c]";

export const fieldLabelClass = "mb-2 block text-sm font-bold leading-none text-white";

export const inputClass =
  "block h-12 w-full rounded-[4px] bg-[#121212] px-3 text-base text-white shadow-[inset_0_0_0_1px_#7c7c7c] transition-shadow duration-100 outline-none placeholder:text-[#b3b3b3] hover:shadow-[inset_0_0_0_1px_#ffffff] focus:shadow-[inset_0_0_0_2px_#ffffff] disabled:opacity-40";

export const primaryButtonClass =
  "inline-flex h-12 items-center justify-center gap-2 rounded-full bg-[#1ed760] px-6 text-base font-bold text-black transition-colors duration-100 enabled:hover:bg-[#3be477] enabled:active:bg-[#1abc54] disabled:cursor-not-allowed disabled:opacity-30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

export const secondaryButtonClass =
  "inline-flex h-12 items-center justify-center gap-2 rounded-full border border-[#7c7c7c] px-6 text-base font-bold text-white transition-colors duration-100 enabled:hover:border-white enabled:active:opacity-70 disabled:cursor-not-allowed disabled:opacity-30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";
