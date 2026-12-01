import Link from "next/link";
import { clsx } from "clsx";

type LogoProps = {
  href?: string;
  size?: "sm" | "md" | "lg";
  /** "light" = for dark / gradient backgrounds. */
  tone?: "dark" | "light";
  className?: string;
};

const sizes = {
  sm: { text: "text-lg", mark: "size-7" },
  md: { text: "text-xl", mark: "size-8" },
  lg: { text: "text-3xl", mark: "size-12" },
} as const;

/**
 * MyTaskSpot logo: a map pin (the "Spot") holding a tick (the "Task"),
 * followed by the wordmark My·Task·Spot.
 */
export function Logo({
  href = "/",
  size = "md",
  tone = "dark",
  className,
}: LogoProps) {
  const s = sizes[size];
  const light = tone === "light";
  return (
    <Link
      href={href}
      aria-label="MyTaskSpot home"
      className={clsx("inline-flex items-center gap-2", s.text, className)}
    >
      <LogoMark className={s.mark} tone={tone} />
      <span className="leading-none tracking-tight">
        <span
          className={clsx(
            "font-semibold",
            light ? "text-sky-200" : "text-brand-600",
          )}
        >
          My
        </span>
        <span className={clsx("font-extrabold", light ? "text-white" : "text-ink")}>
          Task
        </span>
        <span
          className={clsx(
            "bg-clip-text font-extrabold text-transparent",
            light
              ? "bg-gradient-to-r from-sky-300 to-fuchsia-300"
              : "bg-gradient-to-r from-blue-600 to-violet-600",
          )}
        >
          Spot
        </span>
      </span>
    </Link>
  );
}

/** The pin + tick icon on its own (also used as the browser tab icon). */
export function LogoMark({
  className,
  tone = "dark",
}: {
  className?: string;
  tone?: "dark" | "light";
}) {
  const id = `mts-pin-${tone}`;
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={clsx("shrink-0", className)}>
      <defs>
        <linearGradient id={id} x1="0.15" y1="0" x2="0.85" y2="1">
          <stop offset="0" stopColor={tone === "light" ? "#60a5fa" : "#2563eb"} />
          <stop offset="1" stopColor={tone === "light" ? "#a78bfa" : "#7c3aed"} />
        </linearGradient>
      </defs>
      {/* the "spot" on the ground */}
      <ellipse cx="16" cy="29.6" rx="4.2" ry="1.4" fill="#ef4444" />
      {/* pin */}
      <path
        d="M16 1.8C9.9 1.8 5.2 6.5 5.2 12.5c0 7.7 9 15.3 9.9 16a1.4 1.4 0 0 0 1.8 0c.9-.7 9.9-8.3 9.9-16C26.8 6.5 22.1 1.8 16 1.8z"
        fill={`url(#${id})`}
      />
      {/* white disc + tick */}
      <circle cx="16" cy="12.6" r="6.6" fill="#fff" />
      <path
        d="M12.7 12.8l2.4 2.4 4.3-4.6"
        fill="none"
        stroke={tone === "light" ? "#4f46e5" : "#2563eb"}
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
