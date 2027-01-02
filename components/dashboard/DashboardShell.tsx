"use client";

import { useEffect, useRef, useState } from "react";
import ParityMark from "@/components/ParityMark";
import { SolarIcon, type SolarIconName } from "./solar-icons";

/* Palette
 * ink   #111113  frame + dock
 * page  #f8f7f3  light rounded page
 * card  #ffffff  cards, floating pills
 * tone  #cfcdc6  every silhouette shape (header + content)
 */

const TONE = "#cfcdc6";

const navItems: { name: SolarIconName; label: string }[] = [
  { name: "home", label: "Home" },
  { name: "chart", label: "Analytics" },
  { name: "layers", label: "Projects" },
  { name: "compass", label: "Explore" },
  { name: "wallet", label: "Wallet" },
  { name: "folder", label: "Files" },
  { name: "settings", label: "Settings" },
];

const quickTools: { name: SolarIconName; label: string }[] = [
  { name: "magicStick", label: "Assistant" },
  { name: "pen", label: "Quick note" },
  { name: "calendar", label: "Schedule" },
  { name: "document", label: "Documents" },
  { name: "filter", label: "Filters" },
];

const menuItems: { name: SolarIconName; width: string }[] = [
  { name: "userCircle", width: "w-20" },
  { name: "wallet", width: "w-16" },
  { name: "layers", width: "w-24" },
  { name: "settings", width: "w-14" },
];

const metrics: { icon: SolarIconName; value: string; spark: string }[] = [
  { icon: "chart", value: "w-24", spark: "M0 22 C10 20 14 12 24 14 C34 16 38 6 50 8 C60 10 66 4 80 2" },
  { icon: "wallet", value: "w-20", spark: "M0 20 C10 24 16 16 26 18 C36 20 42 10 54 12 C64 14 70 8 80 10" },
  { icon: "layers", value: "w-28", spark: "M0 18 C10 10 18 14 28 10 C38 6 46 14 56 8 C66 2 74 6 80 4" },
  { icon: "compass", value: "w-[72px]", spark: "M0 24 C12 22 18 18 28 20 C38 22 44 14 56 16 C66 18 72 12 80 8" },
];

const tableRows: { bar: string; cells: string[]; pill: string }[] = [
  { bar: "w-28", cells: ["w-20", "w-14"], pill: "w-16" },
  { bar: "w-36", cells: ["w-24", "w-16"], pill: "w-20" },
  { bar: "w-24", cells: ["w-16", "w-20"], pill: "w-14" },
  { bar: "w-32", cells: ["w-20", "w-12"], pill: "w-16" },
  { bar: "w-26", cells: ["w-24", "w-16"], pill: "w-20" },
];

function Toned({ className }: { className?: string }) {
  return <div className={`rounded-full bg-[#cfcdc6] ${className ?? ""}`} />;
}

function tooltipClass() {
  return "pointer-events-none absolute z-50 whitespace-nowrap rounded-full bg-[#111113] px-2.5 py-1 text-[11px] font-medium leading-none text-white opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100";
}

function LineChart() {
  return (
    <svg viewBox="0 0 520 180" preserveAspectRatio="none" className="mt-4 h-[180px] w-full" aria-hidden="true">
      <path
        d="M0 142 C36 132 58 96 96 104 C134 112 156 62 196 72 C236 82 258 40 298 56 C338 72 360 116 400 100 C440 84 470 52 520 38 L520 180 L0 180 Z"
        fill={TONE}
      />
      {[
        [96, 104],
        [196, 72],
        [298, 56],
        [400, 100],
        [512, 42],
      ].map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r={5} fill="#ffffff" />
      ))}
    </svg>
  );
}

function Gauge() {
  return (
    <svg viewBox="0 0 200 124" className="mx-auto mt-4 h-[124px] w-full max-w-[200px]" aria-hidden="true">
      <path
        d="M22 108 A78 78 0 0 1 178 108"
        fill="none"
        stroke={TONE}
        strokeWidth={20}
        strokeLinecap="round"
      />
      <line x1="100" y1="108" x2="136" y2="72" stroke={TONE} strokeWidth={6} strokeLinecap="round" />
      <circle cx="100" cy="108" r="9" fill={TONE} />
      <circle cx="100" cy="108" r="3.5" fill="#ffffff" />
    </svg>
  );
}

function radarPoints(scale: number) {
  const cx = 100;
  const cy = 100;
  return Array.from({ length: 6 }, (_, i) => {
    const a = (-90 + i * 60) * (Math.PI / 180);
    const r = 86 * scale;
    return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
  }).join(" ");
}

function radarDataPoints() {
  const cx = 100;
  const cy = 100;
  const vals = [0.82, 0.52, 0.74, 0.46, 0.88, 0.6];
  return vals
    .map((v, i) => {
      const a = (-90 + i * 60) * (Math.PI / 180);
      const r = 86 * v;
      return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
    })
    .join(" ");
}

function Radar() {
  return (
    <svg viewBox="0 0 200 200" className="mx-auto mt-3 h-[180px] w-full max-w-[200px]" aria-hidden="true">
      {[1, 0.66, 0.33].map((s) => (
        <polygon
          key={s}
          points={radarPoints(s)}
          fill="none"
          stroke={TONE}
          strokeWidth={2}
          strokeLinejoin="round"
        />
      ))}
      {Array.from({ length: 6 }, (_, i) => {
        const a = (-90 + i * 60) * (Math.PI / 180);
        return (
          <line
            key={i}
            x1={100}
            y1={100}
            x2={(100 + 86 * Math.cos(a)).toFixed(1)}
            y2={(100 + 86 * Math.sin(a)).toFixed(1)}
            stroke={TONE}
            strokeWidth={2}
          />
        );
      })}
      <polygon
        points={radarDataPoints()}
        fill={TONE}
        stroke="#ffffff"
        strokeWidth={5}
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function DashboardShell() {
  const [activeNav, setActiveNav] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    function onPointerDown(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setMenuOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  return (
    <div className="relative h-dvh overflow-hidden bg-[#111113] p-3">
      {/* The light, rounded page: 12px ink frame all around. */}
      <div className="relative h-full overflow-hidden rounded-[26px] bg-[#f8f7f3]">
        {/* Floating header: logo top-left, search + bell + profile menu on the right. */}
        <header className="absolute inset-x-0 top-0 z-30 flex items-center justify-between gap-2 px-4 py-4 sm:px-7 sm:py-6">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-[#cfcdc6]">
            <ParityMark size={20} decorative tone="monochrome" style={{ color: TONE }} />
          </div>

          <div className="flex items-center gap-2">
            <div className="flex h-11 w-11 items-center justify-center gap-2 rounded-full bg-white px-0 text-[#cfcdc6] sm:w-[240px] sm:justify-start sm:px-4">
              <SolarIcon name="magnifer" size={18} />
              <div className="hidden h-2 w-24 rounded-full bg-[#cfcdc6] sm:block" />
            </div>

            <button
              type="button"
              aria-label="Notifications"
              className="group relative flex h-11 w-11 items-center justify-center rounded-full bg-white text-[#cfcdc6]"
            >
              <SolarIcon name="bell" size={19} />
              <span className="absolute right-[11px] top-[11px] h-2.5 w-2.5 rounded-full border-2 border-white bg-[#cfcdc6]" />
            </button>

            <div ref={menuRef} className="relative">
              <button
                type="button"
                aria-label="Profile menu"
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                onClick={() => setMenuOpen((v) => !v)}
                className="flex h-11 items-center gap-2 rounded-full bg-white pl-1.5 pr-2.5 text-[#cfcdc6]"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#cfcdc6] text-white">
                  <SolarIcon name="userCircle" size={22} />
                </span>
                <span className="hidden h-2 w-14 rounded-full bg-[#cfcdc6] sm:block" />
                <SolarIcon
                  name="chevronDown"
                  size={16}
                  className={menuOpen ? "rotate-180 transition-transform" : "transition-transform"}
                />
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 top-full z-50 mt-2 w-52 rounded-[20px] bg-white p-2"
                >
                  {menuItems.map((item) => (
                    <button
                      key={item.name}
                      type="button"
                      role="menuitem"
                      onClick={() => setMenuOpen(false)}
                      className="flex w-full items-center gap-3 rounded-full px-3 py-2.5 text-left text-[#cfcdc6] hover:bg-[#f4f2ed]"
                    >
                      <SolarIcon name={item.name} size={18} />
                      <span className={`h-2 rounded-full bg-[#cfcdc6] ${item.width}`} />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Quick tools: floating pill on the left. */}
        <nav
          aria-label="Quick tools"
          className="absolute left-3 top-1/2 z-30 flex -translate-y-1/2 flex-col gap-1 rounded-full bg-white p-1.5 sm:left-6"
        >
          {quickTools.map((tool) => (
            <button
              key={tool.name}
              type="button"
              aria-label={tool.label}
              className="group relative flex h-9 w-9 items-center justify-center rounded-full text-[#cfcdc6] transition-colors duration-150 hover:bg-[#f4f2ed] sm:h-10 sm:w-10"
            >
              <SolarIcon name={tool.name} size={18} />
              <span className={`${tooltipClass()} left-full top-1/2 ml-3 -translate-y-1/2`}>
                {tool.label}
              </span>
            </button>
          ))}
        </nav>

        {/* Scrollable page content, 960px max width. */}
        <div className="h-full overflow-y-auto">
          <main className="mx-auto w-full max-w-[960px] pb-44 pl-16 pr-4 pt-24 sm:pl-20 sm:pr-6 sm:pt-28 lg:px-6">
            {/* One line of page text + solid button */}
            <div className="flex items-center justify-between gap-6">
              <Toned className="h-4 w-full max-w-[420px]" />
              <div className="h-11 w-28 shrink-0 rounded-[14px] bg-[#cfcdc6] sm:w-32" />
            </div>

            {/* Four metric cards, 6px apart */}
            <section aria-label="Metrics" className="mt-8 grid grid-cols-2 gap-[6px] lg:grid-cols-4">
              {metrics.map((m) => (
                <div key={m.icon} className="rounded-[20px] bg-white p-5">
                  <div className="flex items-start justify-between gap-3">
                    <Toned className="mt-1 h-2.5 w-16" />
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#f8f7f3] text-[#cfcdc6]">
                      <SolarIcon name={m.icon} size={16} />
                    </span>
                  </div>
                  <div className={`mt-5 h-7 rounded-xl bg-[#cfcdc6] ${m.value}`} />
                  <div className="mt-3 flex items-center gap-2">
                    <Toned className="h-2 w-9" />
                    <Toned className="h-2 w-14" />
                  </div>
                  <svg viewBox="0 0 80 28" preserveAspectRatio="none" className="mt-5 h-7 w-full text-[#cfcdc6]" aria-hidden="true">
                    <path d={m.spark} fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" />
                  </svg>
                </div>
              ))}
            </section>

            {/* Row: line chart, gauge, radar */}
            <section aria-label="Overview" className="mt-2 grid gap-[6px] lg:grid-cols-[1.6fr_1fr_1fr]">
              <div className="rounded-[20px] bg-white p-5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <Toned className="h-3 w-28" />
                    <Toned className="mt-2.5 h-5 w-20 rounded-lg" />
                  </div>
                  <Toned className="h-7 w-16 rounded-full" />
                </div>
                <LineChart />
              </div>

              <div className="rounded-[20px] bg-white p-5">
                <div className="flex items-center justify-between gap-3">
                  <Toned className="h-3 w-20" />
                  <Toned className="h-7 w-12 rounded-full" />
                </div>
                <Gauge />
                <div className="mt-3 flex items-center justify-center gap-3">
                  <Toned className="h-2 w-10" />
                  <Toned className="h-2 w-10" />
                </div>
              </div>

              <div className="rounded-[20px] bg-white p-5">
                <div className="flex items-center justify-between gap-3">
                  <Toned className="h-3 w-16" />
                  <Toned className="h-7 w-12 rounded-full" />
                </div>
                <Radar />
              </div>
            </section>

            {/* Table */}
            <section aria-label="Recent activity" className="mt-2 rounded-[20px] bg-white p-5">
              <div className="flex items-center justify-between gap-3">
                <Toned className="h-3 w-24" />
                <Toned className="h-7 w-20 rounded-full" />
              </div>

              <div className="mt-6 hidden grid-cols-[2fr_1fr_1fr_1fr] items-center gap-6 px-1 sm:grid">
                <Toned className="h-2 w-16" />
                <Toned className="h-2 w-12" />
                <Toned className="h-2 w-12" />
                <Toned className="h-2 w-10" />
              </div>

              <ul className="mt-2 space-y-1">
                {tableRows.map((row, i) => (
                  <li
                    key={i}
                    className="grid grid-cols-[1fr_auto] items-center gap-4 rounded-2xl px-1 py-3 sm:grid-cols-[2fr_1fr_1fr_1fr] sm:gap-6"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="h-9 w-9 shrink-0 rounded-full bg-[#cfcdc6]" />
                      <div className="min-w-0">
                        <Toned className={`h-2.5 max-w-full ${row.bar}`} />
                        <Toned className="mt-2 h-2 w-14" />
                      </div>
                    </div>
                    <div className="hidden sm:block">
                      <Toned className={`h-2 ${row.cells[0]}`} />
                    </div>
                    <div className="hidden sm:block">
                      <Toned className={`h-2 ${row.cells[1]}`} />
                    </div>
                    <div className="flex justify-end sm:justify-start">
                      <Toned className={`h-6 rounded-full ${row.pill}`} />
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          </main>
        </div>
      </div>

      {/* Dock: one ink SVG path, a notch of the frame rising from the bottom with an S-curve on each side. */}
      <div className="pointer-events-none absolute bottom-0 left-1/2 z-40 w-[660px] max-w-full -translate-x-1/2">
        <svg
          viewBox="0 0 660 110"
          preserveAspectRatio="none"
          className="block h-[110px] w-full"
          aria-hidden="true"
        >
          <path
            d="M0 110 L0 98 L12 98 C66 98 66 12 120 12 L540 12 C594 12 594 98 648 98 L660 98 L660 110 Z"
            fill="#111113"
          />
        </svg>
      </div>

      {/* Seven round dock buttons; the open one is white. */}
      <nav
        aria-label="Main"
        className="absolute bottom-[27px] left-1/2 z-50 flex -translate-x-1/2 items-center gap-1.5 sm:gap-2.5"
      >
        {navItems.map((item, i) => {
          const open = activeNav === i;
          return (
            <button
              key={item.name}
              type="button"
              aria-label={item.label}
              aria-current={open ? "page" : undefined}
              onClick={() => setActiveNav(i)}
              className={`group relative flex h-10 w-10 items-center justify-center rounded-full transition-colors duration-150 sm:h-11 sm:w-11 ${
                open
                  ? "bg-white text-[#111113]"
                  : "bg-[#232327] text-[#8e8e96] hover:bg-[#2c2c31] hover:text-[#cfcdc6]"
              }`}
            >
              <SolarIcon name={item.name} size={19} />
              <span className={`${tooltipClass()} bottom-full left-1/2 mb-3 -translate-x-1/2`}>
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
