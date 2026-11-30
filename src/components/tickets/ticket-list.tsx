import Link from "next/link";
import {
  PriorityBadge,
  RecurringBadge,
  SourceBadge,
  StatusBadge,
} from "./badges";
import { TargetIndicator } from "./target-indicator";
import { LocalTime } from "@/components/ui/local-time";
import type { TicketListItem } from "@/lib/data/tickets";

type Props = {
  tickets: TicketListItem[];
  dueSoonRatio: number;
  serverNow: number;
  showAssignee?: boolean;
  emptyMessage?: string;
};

function requesterLabel(t: TicketListItem) {
  return t.contact_name || t.contact_email || t.reporter_name || "—";
}

/** Table on large screens, stacked cards on small screens. */
export function TicketList({
  tickets,
  dueSoonRatio,
  serverNow,
  showAssignee = true,
  emptyMessage,
}: Props) {
  if (tickets.length === 0) {
    return (
      <div className="border-line bg-surface text-muted rounded-xl border border-dashed px-6 py-12 text-center text-sm">
        {emptyMessage ?? "No tickets match these filters."}
      </div>
    );
  }

  return (
    <>
      {/* Desktop table */}
      <div className="border-line bg-surface hidden overflow-hidden rounded-xl border shadow-sm md:block">
        <table className="w-full text-sm">
          <thead className="border-line bg-page text-muted border-b text-left text-xs font-semibold tracking-wide uppercase">
            <tr>
              <th scope="col" className="px-4 py-3">
                Ticket
              </th>
              <th scope="col" className="px-4 py-3">
                Priority
              </th>
              <th scope="col" className="px-4 py-3">
                Status
              </th>
              <th scope="col" className="px-4 py-3">
                Target
              </th>
              {showAssignee && (
                <th scope="col" className="px-4 py-3">
                  Assignee
                </th>
              )}
              <th scope="col" className="px-4 py-3">
                Updated
              </th>
            </tr>
          </thead>
          <tbody className="divide-line divide-y">
            {tickets.map((t) => (
              <tr key={t.id} className="group hover:bg-page/60">
                <td className="max-w-md px-4 py-3">
                  <Link
                    href={`/tickets/${t.ticket_key}`}
                    className="block focus:outline-none"
                  >
                    <span className="text-muted font-mono text-xs">
                      {t.ticket_key}
                    </span>
                    <span className="text-ink group-hover:text-brand-700 block truncate font-medium">
                      {t.title}
                    </span>
                    <span className="text-muted mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                      {requesterLabel(t)}
                      {t.is_recurring && (
                        <RecurringBadge occurrence={t.occurrence_number} />
                      )}
                      <SourceBadge source={t.source} />
                    </span>
                  </Link>
                </td>
                <td className="px-4 py-3">
                  <PriorityBadge priority={t.priority} />
                </td>
                <td className="px-4 py-3">
                  <StatusBadge status={t.status} />
                </td>
                <td className="px-4 py-3">
                  <TargetIndicator
                    ticket={t}
                    dueSoonRatio={dueSoonRatio}
                    serverNow={serverNow}
                  />
                </td>
                {showAssignee && (
                  <td className="text-muted px-4 py-3">
                    {t.assignee_name || (
                      <span className="italic">Unassigned</span>
                    )}
                  </td>
                )}
                <td className="text-muted px-4 py-3 whitespace-nowrap">
                  <LocalTime iso={t.updated_at} format="relative" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile cards */}
      <ul className="space-y-3 md:hidden">
        {tickets.map((t) => (
          <li key={t.id}>
            <Link
              href={`/tickets/${t.ticket_key}`}
              className="border-line bg-surface active:bg-page block rounded-xl border p-4 shadow-sm"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted font-mono text-xs">
                  {t.ticket_key}
                </span>
                <PriorityBadge priority={t.priority} />
              </div>
              <p className="text-ink mt-1 font-medium">{t.title}</p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <StatusBadge status={t.status} />
                <TargetIndicator
                  ticket={t}
                  dueSoonRatio={dueSoonRatio}
                  serverNow={serverNow}
                />
                {t.is_recurring && (
                  <RecurringBadge occurrence={t.occurrence_number} />
                )}
              </div>
              <p className="text-muted mt-3 text-xs">
                {showAssignee && <>{t.assignee_name ?? "Unassigned"} · </>}
                Updated <LocalTime iso={t.updated_at} format="relative" />
              </p>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
