import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock, Plus, Repeat } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { listSeries, listTemplates } from "@/lib/data/recurring";
import { Alert } from "@/components/ui/alert";
import { LinkButton } from "@/components/ui/button";
import { Card, CardBody, CardHeader, PageHeader } from "@/components/ui/card";
import { LocalTime } from "@/components/ui/local-time";
import { PriorityBadge } from "@/components/tickets/badges";
import { TemplateRow } from "@/components/recurring/template-row";

export const metadata: Metadata = { title: "Recurring" };

export default async function RecurringPage({
  searchParams,
}: PageProps<"/recurring">) {
  await requireStaff();
  const sp = await searchParams;
  const showInactive = sp.inactive === "1";
  const [series, templates] = await Promise.all([
    listSeries(showInactive),
    listTemplates(),
  ]);

  return (
    <>
      {sp.deleted && (
        <Alert tone="success" className="mb-6">
          Recurring issue deleted. Its tickets were kept.
        </Alert>
      )}
      <PageHeader
        title="Recurring"
        description="Issues that keep happening, and work that repeats on a schedule."
        actions={
          <>
            <LinkButton href="/recurring/templates/new" variant="secondary">
              <CalendarClock className="size-4" aria-hidden="true" />
              New scheduled task
            </LinkButton>
            <LinkButton href="/recurring/new">
              <Plus className="size-4" aria-hidden="true" />
              New recurring issue
            </LinkButton>
          </>
        }
      />

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader
            title={
              <span className="inline-flex items-center gap-2">
                <Repeat className="size-4 text-purple-600" aria-hidden="true" />{" "}
                Recurring issues
              </span>
            }
            description="Each ticket linked to an issue counts as an occurrence."
            actions={
              <Link
                href={showInactive ? "/recurring" : "/recurring?inactive=1"}
                className="text-brand-600 hover:text-brand-700 text-sm font-medium"
              >
                {showInactive ? "Hide inactive" : "Show inactive"}
              </Link>
            }
          />
          <CardBody>
            {series.length === 0 ? (
              <p className="text-muted py-6 text-center text-sm">
                No recurring issues yet. Create one, or use “Mark as recurring”
                on a ticket.
              </p>
            ) : (
              <ul className="divide-line -mx-2 divide-y">
                {series.map((s) => (
                  <li key={s.id}>
                    <Link
                      href={`/recurring/${s.id}`}
                      className="hover:bg-page flex items-center justify-between gap-3 rounded-lg px-2 py-3"
                    >
                      <span className="min-w-0">
                        <span className="flex items-center gap-2">
                          <PriorityBadge priority={s.default_priority} />
                          <span className="text-ink truncate font-medium">
                            {s.title}
                          </span>
                          {!s.is_active && (
                            <span className="text-muted text-xs">
                              (inactive)
                            </span>
                          )}
                        </span>
                        <span className="text-muted mt-0.5 block text-xs">
                          {s.last_seen_at ? (
                            <>
                              Last seen{" "}
                              <LocalTime
                                iso={s.last_seen_at}
                                format="relative"
                              />{" "}
                              · first seen{" "}
                              <LocalTime iso={s.first_seen_at} format="date" />
                            </>
                          ) : (
                            "No occurrences yet"
                          )}
                        </span>
                      </span>
                      <span className="shrink-0 rounded-full bg-purple-50 px-2.5 py-0.5 text-sm font-semibold text-purple-700 tabular-nums">
                        {s.occurrence_count}×
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title={
              <span className="inline-flex items-center gap-2">
                <CalendarClock
                  className="text-brand-600 size-4"
                  aria-hidden="true"
                />{" "}
                Scheduled tasks
              </span>
            }
            description="Tickets are created automatically (checked every 15 minutes)."
          />
          <CardBody>
            {templates.length === 0 ? (
              <p className="text-muted py-6 text-center text-sm">
                No scheduled tasks yet.
              </p>
            ) : (
              <ul className="divide-line divide-y">
                {templates.map((t) => (
                  <TemplateRow key={t.id} t={t} showSeries />
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>
    </>
  );
}
