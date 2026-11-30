"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, AlertTriangle, Clock, PauseCircle } from "lucide-react";
import { markWorkaround } from "@/actions/tickets";
import { LocalTime } from "@/components/ui/local-time";
import { formatDuration } from "@/lib/target-time";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";
import type { TicketStatus } from "@/types/database";

type Milestone = {
  label: string;
  /** what counts as meeting it */
  meaning: string;
  dueAt: string | null;
  metAt: string | null;
};

type Props = {
  ticketId: string;
  status: TicketStatus;
  response: Milestone;
  initial: Milestone;
  final: Milestone;
  supportHours: string;
  canMarkWorkaround: boolean;
  serverNow: number;
};

function MilestoneRow({
  m,
  status,
  now,
  action,
}: {
  m: Milestone;
  status: TicketStatus;
  now: number;
  action?: React.ReactNode;
}) {
  let tone = "text-ink";
  let Icon = Clock;
  let text: string;
  const due = m.dueAt ? Date.parse(m.dueAt) : null;

  if (m.metAt) {
    const late = due !== null && Date.parse(m.metAt) > due;
    Icon = late ? AlertTriangle : CheckCircle2;
    tone = late ? "text-danger-700" : "text-green-700";
    text = late
      ? `Met late (by ${formatDuration(Date.parse(m.metAt) - (due ?? 0))})`
      : "Met on time";
  } else if (due === null) {
    text = "—";
  } else if (status === "on_hold") {
    Icon = PauseCircle;
    tone = "text-muted";
    text = "Paused (On Hold)";
  } else if (now >= due) {
    Icon = AlertTriangle;
    tone = "text-danger-700";
    text = `Overdue by ${formatDuration(now - due)}`;
  } else {
    text = `Due in ${formatDuration(due - now)}`;
  }

  return (
    <li className="py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-ink text-sm font-medium">{m.label}</p>
          <p className="text-muted text-xs">{m.meaning}</p>
        </div>
        <span
          className={cn(
            "inline-flex shrink-0 items-center gap-1 text-xs font-semibold",
            tone,
          )}
        >
          <Icon className="size-3.5" aria-hidden="true" />
          {text}
        </span>
      </div>
      <p className="text-muted mt-1 text-xs">
        Due <LocalTime iso={m.dueAt} />
        {m.metAt && (
          <>
            {" "}
            · done <LocalTime iso={m.metAt} />
          </>
        )}
      </p>
      {action}
    </li>
  );
}

/** The three SLA deadlines for a ticket with live countdowns. */
export function SlaPanel(props: Props) {
  const now = useNow(props.serverNow);
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();

  const workaroundButton =
    props.canMarkWorkaround && !props.initial.metAt ? (
      <div className="mt-2">
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await markWorkaround(props.ticketId);
              if (r.error) setError(r.error);
              else router.refresh();
            })
          }
          className="border-line text-ink hover:bg-page rounded-lg border px-3 py-1.5 text-xs font-medium disabled:opacity-60"
        >
          {pending ? "Saving…" : "Mark workaround provided"}
        </button>
        {error && <p className="text-danger-600 mt-1 text-xs">{error}</p>}
      </div>
    ) : null;

  return (
    <div>
      <ul className="divide-line divide-y">
        <MilestoneRow m={props.response} status={props.status} now={now} />
        <MilestoneRow
          m={props.initial}
          status={props.status}
          now={now}
          action={workaroundButton}
        />
        <MilestoneRow m={props.final} status={props.status} now={now} />
      </ul>
      <p className="text-muted border-line mt-1 border-t pt-3 text-xs">
        Support hours: {props.supportHours} (Singapore time). The clock pauses
        while On Hold.
      </p>
    </div>
  );
}
