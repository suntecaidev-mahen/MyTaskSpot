import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

type Tone = "critical" | "warning" | "brand" | "neutral" | "good" | "violet";

const TONES: Record<Tone, string> = {
  critical: "from-rose-500 to-red-600 shadow-red-500/30",
  warning: "from-amber-400 to-orange-500 shadow-orange-500/30",
  brand: "from-sky-500 to-blue-600 shadow-blue-500/30",
  violet: "from-violet-500 to-fuchsia-600 shadow-fuchsia-500/30",
  neutral: "from-slate-500 to-slate-700 shadow-slate-500/30",
  good: "from-emerald-500 to-teal-600 shadow-emerald-500/30",
};

type Props = {
  label: string;
  value: number;
  icon: LucideIcon;
  href: string;
  tone: Tone;
  hint?: string;
};

/** Colourful headline number. Label + icon carry the meaning, not colour alone. */
export function StatTile({
  label,
  value,
  icon: Icon,
  href,
  tone,
  hint,
}: Props) {
  return (
    <Link
      href={href}
      className={cn(
        "group relative isolate flex min-h-32 flex-col justify-between overflow-hidden rounded-2xl bg-gradient-to-br p-4 text-white shadow-lg transition-transform hover:-translate-y-0.5 hover:shadow-xl",
        TONES[tone],
      )}
    >
      {/* big faded icon in the corner */}
      <Icon
        aria-hidden="true"
        className="absolute -right-4 -bottom-4 -z-10 size-24 text-white/15 transition-transform group-hover:scale-110"
      />
      <span className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold text-white/90">{label}</span>
        <span className="flex size-9 items-center justify-center rounded-xl bg-white/20 ring-1 ring-white/30 backdrop-blur">
          <Icon className="size-5" aria-hidden="true" />
        </span>
      </span>
      <span>
        <span className="block text-4xl font-bold tracking-tight tabular-nums">
          {value}
        </span>
        {hint && (
          <span className="mt-0.5 block text-xs text-white/80">{hint}</span>
        )}
      </span>
    </Link>
  );
}
