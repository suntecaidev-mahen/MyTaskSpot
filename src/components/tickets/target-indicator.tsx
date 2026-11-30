"use client";

import {
  AlarmClock,
  CheckCircle2,
  Clock,
  PauseCircle,
  AlertTriangle,
} from "lucide-react";
import {
  computeTarget,
  formatDuration,
  type TargetInput,
} from "@/lib/target-time";
import { cn } from "@/lib/utils";
import { useNow } from "@/lib/use-now";

type Props = {
  ticket: TargetInput & { resolved_late?: boolean };
  dueSoonRatio?: number;
  /** "pill" for lists, "block" for the ticket detail header. */
  variant?: "pill" | "block";
  /** Server's "now" for the first render (avoids a hydration mismatch). */
  serverNow: number;
};

const STYLES = {
  overdue: "bg-danger-50 text-danger-700 ring-danger-100",
  due_soon: "bg-warning-50 text-warning-700 ring-warning-100",
  on_track: "bg-page text-ink ring-line",
  paused: "bg-page text-muted ring-line",
  done: "bg-page text-muted ring-line",
} as const;

export function TargetIndicator({
  ticket,
  dueSoonRatio = 0.25,
  variant = "pill",
  serverNow,
}: Props) {
  const current = useNow(serverNow);
  const { state, remainingMs } = computeTarget(ticket, current, dueSoonRatio);
  const dur = formatDuration(remainingMs);

  let Icon = Clock;
  let text: string;
  switch (state) {
    case "overdue":
      Icon = AlertTriangle;
      text = `Overdue by ${dur}`;
      break;
    case "due_soon":
      Icon = AlarmClock;
      text = `Due in ${dur}`;
      break;
    case "on_track":
      text = `Due in ${dur}`;
      break;
    case "paused":
      Icon = PauseCircle;
      text = remainingMs > 0 ? `Paused · ${dur} left` : `Paused · ${dur} over`;
      break;
    case "done":
      Icon = CheckCircle2;
      text = ticket.resolved_late ? "Resolved late" : "Resolved on time";
      break;
  }

  const label =
    state === "on_track"
      ? "On track"
      : state === "due_soon"
        ? "Due soon"
        : state === "overdue"
          ? "Overdue"
          : null;

  if (variant === "block") {
    return (
      <div
        className={cn(
          "inline-flex items-center gap-3 rounded-lg px-3 py-2 ring-1 ring-inset",
          STYLES[state],
        )}
      >
        <Icon className="size-5 shrink-0" aria-hidden="true" />
        <div className="leading-tight">
          {label && (
            <div className="text-xs font-semibold tracking-wide uppercase opacity-80">
              {label}
            </div>
          )}
          <div className="text-sm font-semibold">{text}</div>
        </div>
      </div>
    );
  }

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset",
        STYLES[state],
      )}
      title={label ?? undefined}
    >
      <Icon className="size-3.5 shrink-0" aria-hidden="true" />
      {text}
    </span>
  );
}
