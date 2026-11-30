import Link from "next/link";
import { clsx } from "clsx";

type LogoProps = {
  href?: string;
  size?: "sm" | "md" | "lg";
  /** "light" = white text, for dark/gradient backgrounds. */
  tone?: "dark" | "light";
  className?: string;
};

const sizes = {
  sm: { text: "text-lg", mark: "size-7" },
  md: { text: "text-xl", mark: "size-8" },
  lg: { text: "text-3xl", mark: "size-11" },
} as const;

/** Colourful ticket mark + text logo ("My" blue, "TaskSpot" ink, red dot). */
export function Logo({
  href = "/",
  size = "md",
  tone = "dark",
  className,
}: LogoProps) {
  const s = sizes[size];
  return (
    <Link
      href={href}
      aria-label="MyTaskSpot home"
      className={clsx(
        "inline-flex items-center gap-2 font-bold tracking-tight",
        s.text,
        className,
      )}
    >
      <LogoMark className={s.mark} />
      <span className="inline-flex items-baseline">
        <span className={tone === "light" ? "text-sky-300" : "text-brand-600"}>
          My
        </span>
        <span className={tone === "light" ? "text-white" : "text-ink"}>
          TaskSpot
        </span>
        <span
          aria-hidden="true"
          className="bg-danger-600 ml-0.5 inline-block size-1.5 rounded-full"
        />
      </span>
    </Link>
  );
}

/** Square app icon: a ticket with a tick on a blue → violet gradient. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      aria-hidden="true"
      className={clsx("shrink-0 drop-shadow-sm", className)}
    >
      <defs>
        <linearGradient id="mts-mark" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2563eb" />
          <stop offset="1" stopColor="#7c3aed" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="8" fill="url(#mts-mark)" />
      <path
        d="M8 10h16a1.5 1.5 0 0 1 1.5 1.5v2.5a2 2 0 0 0 0 4v2.5A1.5 1.5 0 0 1 24 22H8a1.5 1.5 0 0 1-1.5-1.5V18a2 2 0 0 0 0-4v-2.5A1.5 1.5 0 0 1 8 10z"
        fill="#fff"
      />
      <path
        d="M12 16.2l2.6 2.6 5.4-5.6"
        stroke="#2563eb"
        strokeWidth="2.2"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="25" cy="7" r="3" fill="#ef4444" stroke="#fff" strokeWidth="1.2" />
    </svg>
  );
}
