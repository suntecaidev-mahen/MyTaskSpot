import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

type Tone = "critical" | "warning" | "brand" | "neutral" | "good";

const TONES: Record<Tone, { icon: string; ring: string }> = {
  critical: { icon: "bg-danger-50 text-danger-600", ring: "ring-danger-100" },
  warning: { icon: "bg-warning-50 text-warning-600", ring: "ring-warning-100" },
  brand: { icon: "bg-brand-50 text-brand-600", ring: "ring-line" },
  neutral: { icon: "bg-page text-muted", ring: "ring-line" },
  good: { icon: "bg-green-50 text-green-700", ring: "ring-line" },
};

type Props = {
  label: string;
  value: number;
  icon: LucideIcon;
  href: string;
  /** Tone applied only when value > 0 (a zero is never alarming). */
  tone: Tone;
  hint?: string;
};

/** Headline number. The value stays in the text colour; the tone is carried by the icon + label. */
export function StatTile({
  label,
  value,
  icon: Icon,
  href,
  tone,
  hint,
}: Props) {
  const t = TONES[value > 0 ? tone : "neutral"];
  return (
    <Link
      href={href}
      className={cn(
        "group bg-surface flex items-start gap-4 rounded-xl p-4 shadow-sm ring-1 transition-shadow ring-inset hover:shadow-md",
        t.ring,
      )}
    >
      <span
        className={cn(
          "flex size-10 shrink-0 items-center justify-center rounded-lg",
          t.icon,
        )}
      >
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <span className="min-w-0">
        <span className="text-muted group-hover:text-ink block text-sm font-medium">
          {label}
        </span>
        <span className="text-ink mt-0.5 block text-3xl font-semibold tracking-tight tabular-nums">
          {value}
        </span>
        {hint && (
          <span className="text-muted mt-0.5 block text-xs">{hint}</span>
        )}
      </span>
    </Link>
  );
}
