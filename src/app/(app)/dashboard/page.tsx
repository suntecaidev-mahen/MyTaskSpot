import type { Metadata } from "next";
import Link from "next/link";
import {
  AlarmClock,
  AlertTriangle,
  CheckCircle2,
  Inbox,
  Plus,
  Repeat,
  UserRound,
} from "lucide-react";
import { isStaff, requireUser } from "@/lib/auth";
import { getDashboardStats, getRecurringSummary } from "@/lib/data/dashboard";
import {
  getDueSoonRatio,
  listTickets,
  parseTicketFilters,
  type TicketFilters,
} from "@/lib/data/tickets";
import {
  PRIORITIES,
  PRIORITY_LABELS,
  STATUSES,
  STATUS_LABELS,
} from "@/lib/labels";
import { Alert } from "@/components/ui/alert";
import { LinkButton } from "@/components/ui/button";
import { Card, CardBody, CardHeader, PageHeader } from "@/components/ui/card";
import { LocalTime } from "@/components/ui/local-time";
import { PriorityBadge } from "@/components/tickets/badges";
import { StatTile } from "@/components/dashboard/stat-tile";
import { BarList } from "@/components/dashboard/bar-list";
import { MiniTicketList } from "@/components/dashboard/mini-ticket-list";

export const metadata: Metadata = { title: "Dashboard" };

const PRIORITY_BAR: Record<string, string> = {
  P0: "bg-danger-600",
  P1: "bg-orange-600",
  P2: "bg-brand-600",
  P3: "bg-slate-400",
};
const STATUS_BAR: Record<string, string> = {
  open: "bg-brand-600",
  in_progress: "bg-indigo-500",
  on_hold: "bg-slate-400",
  resolved: "bg-green-600",
  closed: "bg-slate-300",
};

const filters = (overrides: Partial<TicketFilters>): TicketFilters => ({
  ...parseTicketFilters({}),
  ...overrides,
});

export default async function DashboardPage({
  searchParams,
}: PageProps<"/dashboard">) {
  const user = await requireUser();
  const staff = isStaff(user.role);
  const params = await searchParams;

  const [stats, ratio, overdue, dueSoon, mine, recurring] = await Promise.all([
    getDashboardStats(),
    getDueSoonRatio(),
    listTickets(filters({ due: "overdue", sort: "target" }), user.id),
    listTickets(filters({ due: "due_soon", sort: "target" }), user.id),
    staff
      ? listTickets(filters({ assignee: "me", sort: "target" }), user.id)
      : listTickets(filters({ sort: "updated" }), user.id),
    staff ? getRecurringSummary() : Promise.resolve(null),
  ]);
  // eslint-disable-next-line react-hooks/purity -- server render time for live countdowns
  const serverNow = Date.now();

  const activeTotal =
    stats.by_status.open +
    stats.by_status.in_progress +
    stats.by_status.on_hold;
  const firstName = user.fullName.split(/\s+/)[0];

  return (
    <>
      {params.welcome && (
        <Alert tone="success" className="mb-6">
          Your password is set. Welcome to MyTaskSpot!
        </Alert>
      )}
      {params.denied && (
        <Alert tone="warning" className="mb-6">
          You don&apos;t have access to that page.
        </Alert>
      )}

      <PageHeader
        title={`Hello, ${firstName}`}
        description={
          staff
            ? `${activeTotal} active ${activeTotal === 1 ? "ticket" : "tickets"} across the team.`
            : `You have ${activeTotal} active ${activeTotal === 1 ? "ticket" : "tickets"}.`
        }
        actions={
          <LinkButton href="/tickets/new">
            <Plus className="size-4" aria-hidden="true" />
            New ticket
          </LinkButton>
        }
      />

      {/* Headline numbers */}
      <section
        aria-label="Summary"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5"
      >
        <StatTile
          label="Overdue"
          value={stats.overdue}
          icon={AlertTriangle}
          tone="critical"
          href="/tickets?due=overdue"
          hint="Past their target time"
        />
        <StatTile
          label="Due soon"
          value={stats.due_soon}
          icon={AlarmClock}
          tone="warning"
          href="/tickets?due=due_soon"
          hint={`Within the last ${Math.round(ratio * 100)}% of target`}
        />
        {staff ? (
          <StatTile
            label="Assigned to me"
            value={stats.my_open}
            icon={UserRound}
            tone="brand"
            href="/tickets?assignee=me"
            hint="Not yet resolved"
          />
        ) : (
          <StatTile
            label="Active tickets"
            value={activeTotal}
            icon={Inbox}
            tone="brand"
            href="/tickets"
            hint="Open, in progress or on hold"
          />
        )}
        {staff ? (
          <StatTile
            label="Unassigned"
            value={stats.unassigned}
            icon={Inbox}
            tone="warning"
            href="/tickets?assignee=unassigned"
            hint="Need an owner"
          />
        ) : (
          <StatTile
            label="Recurring"
            value={stats.recurring_open}
            icon={Repeat}
            tone="neutral"
            href="/tickets?recurring=1"
            hint="Active recurring issues"
          />
        )}
        <StatTile
          label="Resolved (7 days)"
          value={stats.resolved_7d}
          icon={CheckCircle2}
          tone="good"
          href="/tickets?status=resolved&sort=updated"
        />
      </section>

      {/* Breakdowns */}
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Active tickets by priority"
            description="Open, in progress and on hold"
          />
          <CardBody>
            <BarList
              ariaLabel="Active tickets by priority"
              items={PRIORITIES.map((p) => ({
                key: p,
                label: `${p} · ${PRIORITY_LABELS[p]}`,
                value: stats.by_priority[p],
                barClass: PRIORITY_BAR[p],
                href: `/tickets?priority=${p}`,
              }))}
            />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Tickets by status" description="All tickets" />
          <CardBody>
            <BarList
              ariaLabel="Tickets by status"
              items={STATUSES.map((s) => ({
                key: s,
                label: STATUS_LABELS[s],
                value: stats.by_status[s],
                barClass: STATUS_BAR[s],
                href: `/tickets?status=${s}`,
              }))}
            />
          </CardBody>
        </Card>
      </div>

      {/* Lists */}
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title={
              <span className="inline-flex items-center gap-2">
                <AlertTriangle
                  className="text-danger-600 size-4"
                  aria-hidden="true"
                />{" "}
                Overdue
              </span>
            }
            actions={
              stats.overdue > 5 && (
                <ViewAll href="/tickets?due=overdue" count={stats.overdue} />
              )
            }
          />
          <CardBody>
            <MiniTicketList
              tickets={overdue.tickets.slice(0, 5)}
              dueSoonRatio={ratio}
              serverNow={serverNow}
              empty="Nothing overdue. 🎉"
            />
          </CardBody>
        </Card>
        <Card>
          <CardHeader
            title={
              <span className="inline-flex items-center gap-2">
                <AlarmClock
                  className="text-warning-600 size-4"
                  aria-hidden="true"
                />{" "}
                Due soon
              </span>
            }
            actions={
              stats.due_soon > 5 && (
                <ViewAll href="/tickets?due=due_soon" count={stats.due_soon} />
              )
            }
          />
          <CardBody>
            <MiniTicketList
              tickets={dueSoon.tickets.slice(0, 5)}
              dueSoonRatio={ratio}
              serverNow={serverNow}
              empty="Nothing due soon."
            />
          </CardBody>
        </Card>
        <Card>
          <CardHeader
            title={staff ? "My assigned tickets" : "My recent tickets"}
            actions={
              <ViewAll
                href={staff ? "/tickets?assignee=me" : "/tickets"}
                count={mine.total}
              />
            }
          />
          <CardBody>
            <MiniTicketList
              tickets={mine.tickets.slice(0, 6)}
              dueSoonRatio={ratio}
              serverNow={serverNow}
              empty={
                staff
                  ? "Nothing assigned to you right now."
                  : "You have no active tickets."
              }
            />
          </CardBody>
        </Card>

        {recurring && (
          <Card>
            <CardHeader
              title={
                <span className="inline-flex items-center gap-2">
                  <Repeat
                    className="size-4 text-purple-600"
                    aria-hidden="true"
                  />{" "}
                  Recurring issues
                </span>
              }
              description={`${stats.recurring_open} active recurring ${stats.recurring_open === 1 ? "ticket" : "tickets"} · ${stats.active_series} tracked ${stats.active_series === 1 ? "issue" : "issues"}`}
              actions={<ViewAll href="/recurring" />}
            />
            <CardBody className="space-y-5">
              <div>
                <h3 className="text-muted mb-2 text-xs font-semibold tracking-wide uppercase">
                  Most frequent
                </h3>
                {recurring.topSeries.length === 0 ? (
                  <p className="text-muted text-sm">No recurring issues yet.</p>
                ) : (
                  <ul className="divide-line -mx-2 divide-y">
                    {recurring.topSeries.map((s) => (
                      <li key={s.id}>
                        <Link
                          href={`/recurring/${s.id}`}
                          className="hover:bg-page flex items-center justify-between gap-3 rounded-lg px-2 py-2"
                        >
                          <span className="min-w-0">
                            <span className="text-ink block truncate text-sm font-medium">
                              {s.title}
                            </span>
                            <span className="text-muted block text-xs">
                              Last seen{" "}
                              <LocalTime
                                iso={s.last_seen_at}
                                format="relative"
                              />
                            </span>
                          </span>
                          <span className="shrink-0 rounded-full bg-purple-50 px-2 py-0.5 text-xs font-semibold text-purple-700 tabular-nums">
                            {s.occurrence_count}×
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div>
                <h3 className="text-muted mb-2 text-xs font-semibold tracking-wide uppercase">
                  Next scheduled tasks
                </h3>
                {recurring.upcoming.length === 0 ? (
                  <p className="text-muted text-sm">No scheduled tasks.</p>
                ) : (
                  <ul className="space-y-2">
                    {recurring.upcoming.map((t) => (
                      <li
                        key={t.id}
                        className="flex items-center justify-between gap-3 text-sm"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <PriorityBadge priority={t.priority} />
                          <span className="text-ink truncate">{t.title}</span>
                        </span>
                        <span className="text-muted shrink-0 text-xs">
                          <LocalTime iso={t.next_run_at} />
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </CardBody>
          </Card>
        )}
      </div>
    </>
  );
}

function ViewAll({ href, count }: { href: string; count?: number }) {
  return (
    <Link
      href={href}
      className="text-brand-600 hover:text-brand-700 text-sm font-medium"
    >
      View all{typeof count === "number" ? ` (${count})` : ""}
    </Link>
  );
}
