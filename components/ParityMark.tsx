import * as React from "react";
// For Next.js Pages Router, move this import into pages/_app.tsx.
import "./parity-mark.css";

export type ParityState =
  | "idle"
  | "checking"
  | "verified"
  | "unverified"
  | "contradicted";

export type ParityTone = "semantic" | "monochrome";

export interface ParityMarkProps
  extends Omit<React.SVGProps<SVGSVGElement>, "children"> {
  /** Live validation state driving geometry and motion. Defaults to "idle". */
  state?: ParityState;
  /** Rendered width and height (px number or any CSS length). Defaults to 24. */
  size?: number | string;
  /** Corner radius in 24×24 viewBox units (0 = sharp Swiss). Defaults to 0.5. */
  cornerRadius?: number;
  /** "semantic" applies muted UI status hues; "monochrome" stays on currentColor. */
  tone?: ParityTone;
  /** Accessible label override. Defaults to a concise label per state. */
  label?: string;
  /** Set true when paired beside redundant visible status text. */
  decorative?: boolean;
}

const DEFAULT_LABELS: Record<ParityState, string> = {
  idle: "Parity",
  checking: "Checking claim",
  verified: "Verified",
  unverified: "Needs context",
  contradicted: "Contradicted",
};

/**
 * Parity Concept 3 — Split Center (01-split-center) animated brand mark.
 * Renders the exact 4 geometric primitives on a 24×24 integer grid (18×18 optical bounds)
 * with zero runtime animation dependencies.
 *
 * Example:
 *   <ParityMark state="checking" size={18} />
 *   <ParityMark state="verified" size={20} tone="monochrome" />
 */
export const ParityMark = React.forwardRef<SVGSVGElement, ParityMarkProps>(
  function ParityMark(
    {
      state = "idle",
      size = 24,
      cornerRadius = 0.5,
      tone = "monochrome",
      label,
      decorative = false,
      className,
      style,
      ...rest
    },
    ref
  ) {
    const dimension = typeof size === "number" ? `${size}px` : size;
    const accessibleLabel = label ?? DEFAULT_LABELS[state];
    const classes = className ? `parity-mark ${className}` : "parity-mark";
    const rx = cornerRadius > 0 ? cornerRadius : undefined;

    return (
      <svg
        ref={ref}
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        width={dimension}
        height={dimension}
        fill="none"
        className={classes}
        data-state={state}
        data-tone={tone}
        role={decorative ? undefined : "img"}
        aria-label={decorative ? undefined : accessibleLabel}
        aria-hidden={decorative ? true : undefined}
        style={style}
        {...rest}
      >
        {!decorative && <title>{accessibleLabel}</title>}
        <rect
          className="parity-mark__bar parity-mark__bar--top"
          x={3}
          y={3}
          width={18}
          height={4}
          rx={rx}
        />
        <rect
          className="parity-mark__bar parity-mark__bar--mid-left"
          x={3}
          y={10}
          width={7}
          height={4}
          rx={rx}
        />
        <rect
          className="parity-mark__bar parity-mark__bar--mid-right"
          x={14}
          y={10}
          width={7}
          height={4}
          rx={rx}
        />
        <rect
          className="parity-mark__bar parity-mark__bar--bottom"
          x={3}
          y={17}
          width={18}
          height={4}
          rx={rx}
        />
      </svg>
    );
  }
);

ParityMark.displayName = "ParityMark";

export default ParityMark;
