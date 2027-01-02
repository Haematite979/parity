import * as React from "react";

const PATHS: Record<string, string[]> = {
  trophy: [
    "M8 4h8v5a4 4 0 0 1-8 0V4Z",
    "M8 6H5v2a3 3 0 0 0 3 3",
    "M16 6h3v2a3 3 0 0 1-3 3",
    "M12 13v4",
    "M9 20h6",
  ],
  flame: ["M12 3c1 3 4 4 4 8a4 4 0 0 1-8 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 0-7Z"],
  target: [
    "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16Z",
    "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z",
    "M12 12h.01",
  ],
  shield: ["M12 3l7 3v5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3Z", "M9 12l2 2 4-4"],
  book: ["M5 4h13v15H7a2 2 0 0 0-2 2V4Z", "M7 4v13h11"],
  bolt: ["M13 3L5 14h6l-1 7 8-11h-6l1-7Z"],
  chart: ["M4 20V10", "M10 20V4", "M16 20v-7", "M2 20h20"],
  scale: [
    "M12 4v16",
    "M7 20h10",
    "M5 8h14",
    "M5 8l-3 6a3 3 0 0 0 6 0L5 8Z",
    "M19 8l-3 6a3 3 0 0 0 6 0l-3-6Z",
  ],
  spark: ["M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z"],
  check: ["M4 12l5 5L20 6"],
  lock: ["M6 11h12v9H6v-9Z", "M8 11V8a4 4 0 0 1 8 0v3"],
  users: [
    "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
    "M3 20a6 6 0 0 1 12 0",
    "M16 5.5a3 3 0 0 1 0 5.5",
    "M21 20a5.5 5.5 0 0 0-4-5.3",
  ],
  star: ["M12 3l2.7 5.5 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.8 1-6.1L3.2 9.4l6.1-.9L12 3Z"],
  clock: ["M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16Z", "M12 8v4l3 2"],
  crown: ["M4 18h16", "M4 18l-1-9 5 4 4-7 4 7 5-4-1 9H4Z"],
};

export interface DashIconProps {
  name: string;
  size?: number;
  className?: string;
}

export default function DashIcon({ name, size = 16, className }: DashIconProps) {
  const paths = PATHS[name] ?? PATHS.spark;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {paths.map((d, i) => (
        <path key={i} d={d} />
      ))}
    </svg>
  );
}
