import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarClock, Plus, Trash2 } from "lucide-react";
import { deleteSeries, updateSeries } from "@/actions/recurring";
import { requireStaff } from "@/lib/auth";
import { getOccurrences, getSeries, listTemplates } from "@/lib/data/recurring";
import { getDueSoonRatio } from "@/lib/data/tickets";
import { Alert } from "@/components/ui/alert";
import { LinkButton } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { LocalTime } from "@/components/ui/local-time";
import { SeriesForm } from "@/components/recurring/series-form";
import { TemplateRow } from "@/components/recurring/template-row";
import { TicketList } from "@/components/tickets/ticket-list";

export async function generateMetadata({
  params,
}: PageProps<"/recurring/[id]">): Promise<Metadata> {
  const { id } = await params;
  const s = await getSeries(id);
  return { title: s?.title ?? "Recurring issue" };
}

function Stat({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="border-line bg-surface rounded-xl border px-4 py-3 shadow-sm">
      <dt className="text-muted text-xs font-medium tracking-wide uppercase">
        {label}
      </dt>
      <dd className="text-ink mt-1 text-lg font-semibold">{children}</dd>
    </div>
  );
}

export default async function SeriesPage({
  params,
  searchParams,
}: PageProps<"/recurring/[id]">) {
  const user = await requireStaff();
  const { id } = await params;
  const sp = await searchParams;
  const series = await getSeries(id);
  if (!series) notFound();

  const [occurrences, templates, ratio] = await Promise.all([
    getOccurrences(series.id),
    listTemplates(series.id),
    getDueSoonRatio(),
  ]);
  // eslint-disable-next-line react-hooks/purity -- server render time for live countdowns
  const serverNow = Date.now();
  const openCount = occurrences.filter(
    (t) => t.status !== "resolved" && t.status !== "closed",
  ).length;

  // Average days between occurrences (needs at least 2)
  let avgGap: string | null = null;
  if (
    series.first_seen_at &&
    series.last_seen_at &&
    series.occurrence_count > 1
  ) {
    const days =
      (Date.parse(series.last_seen_at) - Date.parse(series.first_seen_at)) /
      86_400_000 /
      (series.occurrence_count - 1);
    avgGap =
      days < 1
        ? `${Math.max(1, Math.round(days * 24))} hours`
        : `${Math.round(days * 10) / 10} days`;
  }

  return (
    <div className="space-y-6">
      {(sp.created || sp.saved || sp.scheduled) && (
        <Alert tone="success">
          {sp.created
            ? "Recurring issue created."
            : sp.scheduled
              ? "Scheduled task created."
              : "Schedule saved."}
        </Alert>
      )}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <nav className="text-muted text-sm">
            <Link href="/recurring" className="hover:text-ink">
              Recurring
            </Link>{" "}
            / Issue
          </nav>
          <h1 className="text-ink mt-1 text-2xl font-semibold tracking-tight break-words">
            {series.title}
          </h1>
          {!series.is_active && (
            <p className="text-muted mt-1 text-sm">Inactive</p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <LinkButton
            href={`/recurring/templates/new?series=${series.id}`}
            variant="secondary"
          >
            <CalendarClock className="size-4" aria-hidden="true" />
            Schedule
          </LinkButton>
          <LinkButton href={`/tickets/new?series=${series.id}`}>
            <Plus className="size-4" aria-hidden="true" />
            Log new occurrence
          </LinkButton>
          {user.role === "admin" && (
            <ConfirmButton
              action={deleteSeries.bind(null, series.id)}
              title="Delete this recurring issue?"
              description="Its tickets are kept but unlinked, and its scheduled tasks are deleted."
              confirmLabel="Delete"
            >
              <Trash2 className="text-danger-600 size-4" aria-hidden="true" />
              <span className="sr-only">Delete recurring issue</span>
            </ConfirmButton>
          )}
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Occurrences">{series.occurrence_count}</Stat>
        <Stat label="Still open">{openCount}</Stat>
        <Stat label="First seen">
          <LocalTime iso={series.first_seen_at} format="date" />
        </Stat>
        <Stat label="Avg. time between">{avgGap ?? "—"}</Stat>
      </dl>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-6">
          <section>
            <h2 className="text-ink mb-3 text-base font-semibold">
              Occurrence history
            </h2>
            <TicketList
              tickets={occurrences}
              dueSoonRatio={ratio}
              serverNow={serverNow}
              emptyMessage="No tickets linked yet. Use “Log new occurrence”, or link an existing ticket from its edit page."
            />
          </section>
          <Card>
            <CardHeader
              title="Scheduled tasks"
              description="Generated tickets are linked to this issue."
            />
            <CardBody>
              {templates.length === 0 ? (
                <p className="text-muted text-sm">
                  None.{" "}
                  <Link
                    href={`/recurring/templates/new?series=${series.id}`}
                    className="text-brand-600 font-medium"
                  >
                    Create a schedule
                  </Link>{" "}
                  for work that repeats.
                </p>
              ) : (
                <ul className="divide-line divide-y">
                  {templates.map((t) => (
                    <TemplateRow key={t.id} t={t} />
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
        </div>

        <Card className="self-start">
          <CardHeader title="Details" />
          <CardBody>
            <SeriesForm
              action={updateSeries.bind(null, series.id)}
              series={series}
              submitLabel="Save"
            />
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
