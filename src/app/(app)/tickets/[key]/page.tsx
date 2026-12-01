import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Pencil, Trash2 } from "lucide-react";
import { deleteTicket } from "@/actions/tickets";
import { isStaff, requireUser } from "@/lib/auth";
import {
  getDueSoonRatio,
  getStaffOptions,
  getTicketByKey,
  getPrioritySettings,
} from "@/lib/data/tickets";
import { slaSummaries } from "@/lib/sla";
import { SlaPanel } from "@/components/tickets/sla-panel";
import { SupportLevelCard } from "@/components/tickets/support-level-card";
import { ISSUE_TYPE_LABEL } from "@/lib/labels";
import {
  PRIORITIES,
  PRIORITY_LABELS,
  SOURCE_LABELS,
  STATUSES,
  STATUS_LABELS,
} from "@/lib/labels";
import { formatDuration } from "@/lib/target-time";
import { Alert } from "@/components/ui/alert";
import { LinkButton } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { markTicketRecurring } from "@/actions/recurring";
import { Repeat } from "lucide-react";
import { LocalTime } from "@/components/ui/local-time";
import {
  PriorityBadge,
  RecurringBadge,
  SourceBadge,
  StatusBadge,
} from "@/components/tickets/badges";
import { QuickField } from "@/components/tickets/quick-field";
import { CommentForm } from "@/components/tickets/comment-form";
import { CommentItem } from "@/components/tickets/comment-item";
import { ActivityTimeline } from "@/components/tickets/activity-timeline";
import { Paperclip } from "lucide-react";
import { getActivity, getAttachments, getComments } from "@/lib/data/comments";
import { TargetIndicator } from "@/components/tickets/target-indicator";

export async function generateMetadata({
  params,
}: PageProps<"/tickets/[key]">): Promise<Metadata> {
  const { key } = await params;
  return { title: key.toUpperCase() };
}

function Meta({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-2 text-sm">
      <dt className="text-muted">{label}</dt>
      <dd className="text-ink text-right font-medium">{children}</dd>
    </div>
  );
}

export default async function TicketPage({
  params,
  searchParams,
}: PageProps<"/tickets/[key]">) {
  const user = await requireUser();
  const staff = isStaff(user.role);
  const { key } = await params;
  const sp = await searchParams;

  const ticket = await getTicketByKey(key);
  if (!ticket) notFound();

  const [staffOptions, ratio, comments, activity, attachments, priorities] =
    await Promise.all([
      staff ? getStaffOptions() : Promise.resolve([]),
      getDueSoonRatio(),
      getComments(ticket.id),
      getActivity(ticket.id),
      getAttachments(ticket.id),
      getPrioritySettings(),
    ]);
  const sla = slaSummaries(priorities)[ticket.priority];
  // eslint-disable-next-line react-hooks/purity -- server render time for the live countdown
  const serverNow = Date.now();

  const canEdit =
    staff || (ticket.reporter_id === user.id && ticket.status === "open");
  const requester =
    ticket.contact_name || ticket.contact_email || ticket.reporter_name || "—";

  return (
    <div className="space-y-6">
      {sp.created && (
        <Alert tone="success">Ticket {ticket.ticket_key} created.</Alert>
      )}
      {sp.saved && <Alert tone="success">Changes saved.</Alert>}

      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <nav className="text-muted text-sm">
            <Link href="/tickets" className="hover:text-ink">
              Tickets
            </Link>{" "}
            / <span className="font-mono">{ticket.ticket_key}</span>
          </nav>
          <h1 className="text-ink mt-1 text-2xl font-semibold tracking-tight break-words">
            {ticket.title}
          </h1>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <PriorityBadge priority={ticket.priority} showLabel />
            <StatusBadge status={ticket.status} />
            {ticket.is_recurring && (
              <RecurringBadge occurrence={ticket.occurrence_number} />
            )}
            <SourceBadge source={ticket.source} />
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <TargetIndicator
            ticket={ticket}
            dueSoonRatio={ratio}
            serverNow={serverNow}
            variant="block"
          />
          {canEdit && (
            <LinkButton
              href={`/tickets/${ticket.ticket_key}/edit`}
              variant="secondary"
            >
              <Pencil className="size-4" aria-hidden="true" />
              Edit
            </LinkButton>
          )}
          {user.role === "admin" && (
            <ConfirmButton
              action={deleteTicket.bind(null, ticket.id)}
              title={`Delete ${ticket.ticket_key}?`}
              description="This permanently deletes the ticket, its comments and its history. This cannot be undone."
              confirmLabel="Delete ticket"
            >
              <Trash2 className="text-danger-600 size-4" aria-hidden="true" />
              <span className="text-danger-600">Delete</span>
            </ConfirmButton>
          )}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        {/* Main column */}
        <div className="min-w-0 space-y-6">
          <Card>
            <CardHeader title="Description" />
            <CardBody>
              {ticket.description ? (
                <p className="text-ink text-sm leading-relaxed break-words whitespace-pre-wrap">
                  {ticket.description}
                </p>
              ) : (
                <p className="text-muted text-sm italic">No description.</p>
              )}
            </CardBody>
          </Card>
          {attachments.length > 0 && (
            <Card>
              <CardHeader title={`Attachments (${attachments.length})`} />
              <CardBody>
                <ul className="flex flex-wrap gap-2">
                  {attachments.map((a) => (
                    <li key={a.id}>
                      <a
                        href={a.url ?? undefined}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="border-line hover:bg-page text-ink inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm"
                      >
                        <Paperclip
                          className="text-muted size-4"
                          aria-hidden="true"
                        />
                        <span className="max-w-[16rem] truncate">
                          {a.file_name}
                        </span>
                        <span className="text-muted text-xs">
                          {Math.max(1, Math.round(a.size_bytes / 1024))} KB
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>
              </CardBody>
            </Card>
          )}

          <Card id="comments" className="scroll-mt-20">
            <CardHeader
              title="Conversation"
              description={
                comments.length === 0
                  ? "No replies yet."
                  : `${comments.length} ${comments.length === 1 ? "message" : "messages"}`
              }
            />
            <CardBody className="space-y-6">
              {comments.length > 0 && (
                <ul className="space-y-4">
                  {comments.map((c) => (
                    <CommentItem
                      key={c.id}
                      comment={c}
                      canEdit={c.author_id === user.id}
                      canDelete={
                        c.author_id === user.id || user.role === "admin"
                      }
                    />
                  ))}
                </ul>
              )}
              <div
                className={
                  comments.length > 0 ? "border-line border-t pt-5" : ""
                }
              >
                <CommentForm
                  ticketId={ticket.id}
                  isStaff={staff}
                  clientLabel={
                    ticket.contact_email
                      ? ticket.contact_name || ticket.contact_email
                      : null
                  }
                />
              </div>
            </CardBody>
          </Card>

          <Card>
            <details open={staff}>
              <summary className="text-ink cursor-pointer list-none px-5 py-4 text-base font-semibold select-none [&::-webkit-details-marker]:hidden">
                History{" "}
                <span className="text-muted text-sm font-normal">
                  ({activity.length})
                </span>
              </summary>
              <div className="border-line border-t px-5 py-4">
                <ActivityTimeline activity={activity} />
              </div>
            </details>
          </Card>
        </div>

        {/* Sidebar */}
        <aside className="space-y-6">
          {ticket.support_level && (
            <Card>
              <CardHeader
                title="Support level"
                description={
                  staff
                    ? "Escalate with a handover note if your team can't solve it."
                    : "Which team is handling your ticket."
                }
              />
              <CardBody>
                <SupportLevelCard
                  ticket={{
                    id: ticket.id,
                    ticket_key: ticket.ticket_key,
                    title: ticket.title,
                    support_level: ticket.support_level,
                  }}
                  escalatedAt={ticket.escalated_at}
                  staff={staffOptions}
                  canEscalate={
                    staff &&
                    ticket.status !== "resolved" &&
                    ticket.status !== "closed"
                  }
                />
              </CardBody>
            </Card>
          )}
          {staff && (
            <Card>
              <CardBody className="space-y-4">
                <QuickField
                  ticketId={ticket.id}
                  field="status"
                  label="Status"
                  value={ticket.status}
                  options={STATUSES.map((s) => ({
                    value: s,
                    label: STATUS_LABELS[s],
                  }))}
                />
                <QuickField
                  ticketId={ticket.id}
                  field="assignee_id"
                  label="Assignee"
                  value={ticket.assignee_id ?? ""}
                  options={[
                    { value: "", label: "Unassigned" },
                    ...staffOptions.map((s) => ({
                      value: s.id,
                      label: s.full_name || s.email,
                    })),
                    // keep a deactivated assignee visible
                    ...(ticket.assignee_id &&
                    !staffOptions.some((s) => s.id === ticket.assignee_id)
                      ? [
                          {
                            value: ticket.assignee_id,
                            label: ticket.assignee_name ?? "Former user",
                          },
                        ]
                      : []),
                  ]}
                />
                <QuickField
                  ticketId={ticket.id}
                  field="priority"
                  label="Priority"
                  value={ticket.priority}
                  options={PRIORITIES.map((p) => ({
                    value: p,
                    label: `${p} · ${PRIORITY_LABELS[p]}`,
                  }))}
                />
                {!ticket.series_id && (
                  <div className="border-line border-t pt-4">
                    <ConfirmButton
                      action={markTicketRecurring.bind(null, ticket.id)}
                      title="Mark as a recurring issue?"
                      description="Creates a recurring issue named after this ticket and links this ticket as its first occurrence. Link future tickets to it to track how often it happens."
                      confirmLabel="Mark as recurring"
                      variant="primary"
                      size="sm"
                    >
                      <Repeat className="size-4" aria-hidden="true" />
                      Mark as recurring
                    </ConfirmButton>
                  </div>
                )}
              </CardBody>
            </Card>
          )}

          <Card>
            <CardHeader
              title="SLA"
              description={`${ticket.priority} · ${
                PRIORITY_LABELS[ticket.priority]
              }`}
            />
            <CardBody className="py-1">
              <SlaPanel
                ticketId={ticket.id}
                status={ticket.status}
                serverNow={serverNow}
                supportHours={sla?.hours ?? "—"}
                canMarkWorkaround={
                  staff &&
                  ticket.status !== "resolved" &&
                  ticket.status !== "closed"
                }
                response={{
                  label: `Response (${sla?.response ?? "—"})`,
                  meaning: "First reply from staff, or moved to In Progress",
                  dueAt: ticket.response_due_at,
                  metAt: ticket.first_response_at,
                }}
                initial={{
                  label: `Initial resolution (${sla?.initial ?? "—"})`,
                  meaning: "Workaround provided",
                  dueAt: ticket.initial_due_at,
                  metAt: ticket.workaround_at,
                }}
                final={{
                  label: `Final resolution (${
                    ticket.target_overridden ? "custom" : (sla?.final ?? "—")
                  })`,
                  meaning: "Ticket resolved",
                  dueAt: ticket.target_at,
                  metAt: ticket.resolved_at,
                }}
              />
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Details" />
            <CardBody className="py-2">
              <dl className="divide-line divide-y">
                <Meta label="Issue type">
                  {ISSUE_TYPE_LABEL(ticket.is_recurring)}
                </Meta>
                {(ticket.cc_emails ?? []).length > 0 && (
                  <Meta label="CC">
                    {(ticket.cc_emails ?? []).map((e) => (
                      <span key={e} className="block font-normal break-all">
                        {e}
                      </span>
                    ))}
                  </Meta>
                )}
                {!staff && (
                  <Meta label="Assignee">
                    {ticket.assignee_name ?? "Not yet assigned"}
                  </Meta>
                )}
                <Meta label="Requester">
                  {requester}
                  {ticket.contact_email && ticket.contact_name && (
                    <span className="text-muted block text-xs font-normal">
                      {ticket.contact_email}
                    </span>
                  )}
                  {staff &&
                    (ticket.contact_id ? (
                      <Link
                        href={`/customers/${ticket.contact_id}`}
                        className="text-brand-600 hover:text-brand-700 mt-1 block text-xs font-semibold"
                      >
                        View customer profile →
                      </Link>
                    ) : ticket.reporter_email ? (
                      <Link
                        href={`/customers?q=${encodeURIComponent(ticket.reporter_email)}`}
                        className="text-brand-600 hover:text-brand-700 mt-1 block text-xs font-semibold"
                      >
                        Find customer →
                      </Link>
                    ) : null)}
                </Meta>
                <Meta label="Source">{SOURCE_LABELS[ticket.source]}</Meta>
                <Meta label="Target">
                  <LocalTime iso={ticket.target_at} />
                  <span className="text-muted block text-xs font-normal">
                    {ticket.target_overridden
                      ? "Custom target"
                      : "Default for priority"}
                    {ticket.total_hold_seconds > 0 &&
                      ` · +${formatDuration(ticket.total_hold_seconds * 1000)} on hold`}
                  </span>
                </Meta>
                <Meta label="Created">
                  <LocalTime iso={ticket.created_at} />
                </Meta>
                <Meta label="Updated">
                  <LocalTime iso={ticket.updated_at} format="relative" />
                </Meta>
                {ticket.resolved_at && (
                  <Meta label="Resolved">
                    <LocalTime iso={ticket.resolved_at} />
                  </Meta>
                )}
                {ticket.closed_at && (
                  <Meta label="Closed">
                    <LocalTime iso={ticket.closed_at} />
                  </Meta>
                )}
                {ticket.series_id && (
                  <Meta label="Recurring issue">
                    {staff ? (
                      <Link
                        href={`/recurring/${ticket.series_id}`}
                        className="text-brand-600 hover:text-brand-700"
                      >
                        {ticket.series_title}
                      </Link>
                    ) : (
                      ticket.series_title
                    )}
                    <span className="text-muted block text-xs font-normal">
                      Occurrence {ticket.occurrence_number} of{" "}
                      {ticket.series_occurrence_count}
                    </span>
                  </Meta>
                )}
              </dl>
            </CardBody>
          </Card>
        </aside>
      </div>
    </div>
  );
}
