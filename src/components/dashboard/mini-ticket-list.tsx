import Image from "next/image";
import Link from "next/link";
import { PriorityBadge } from "@/components/tickets/badges";
import { TargetIndicator } from "@/components/tickets/target-indicator";
import type { TicketListItem } from "@/lib/data/tickets";

/** Compact ticket rows for dashboard panels. */
export function MiniTicketList({
  tickets,
  dueSoonRatio,
  serverNow,
  empty,
}: {
  tickets: TicketListItem[];
  dueSoonRatio: number;
  serverNow: number;
  empty: string;
}) {
  if (tickets.length === 0)
    return (
      <div className="flex flex-col items-center py-4 text-center">
        <Image
          src="/illustrations/all-clear.svg"
          alt=""
          width={160}
          height={110}
          unoptimized
          className="h-24 w-auto"
        />
        <p className="text-muted mt-2 text-sm">{empty}</p>
      </div>
    );

  return (
    <ul className="divide-line -mx-2 divide-y">
      {tickets.map((t) => (
        <li key={t.id}>
          <Link
            href={`/tickets/${t.ticket_key}`}
            className="hover:bg-page flex flex-col gap-1.5 rounded-lg px-2 py-2.5 sm:flex-row sm:items-center sm:gap-3"
          >
            <span className="flex min-w-0 flex-1 items-center gap-2">
              <PriorityBadge priority={t.priority} />
              <span className="text-muted font-mono text-xs">
                {t.ticket_key}
              </span>
              <span className="text-ink truncate text-sm font-medium">
                {t.title}
              </span>
            </span>
            <span className="shrink-0">
              <TargetIndicator
                ticket={t}
                dueSoonRatio={dueSoonRatio}
                serverNow={serverNow}
              />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
