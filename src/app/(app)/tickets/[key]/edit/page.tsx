import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { updateTicket } from "@/actions/tickets";
import { isStaff, requireUser } from "@/lib/auth";
import {
  getPrioritySettings,
  getSeriesOptions,
  getStaffOptions,
  getTicketByKey,
} from "@/lib/data/tickets";
import { Card, CardBody, PageHeader } from "@/components/ui/card";
import { TicketForm } from "@/components/tickets/ticket-form";
import type { TicketPriority } from "@/types/database";

export async function generateMetadata({
  params,
}: PageProps<"/tickets/[key]/edit">): Promise<Metadata> {
  const { key } = await params;
  return { title: `Edit ${key.toUpperCase()}` };
}

export default async function EditTicketPage({
  params,
}: PageProps<"/tickets/[key]/edit">) {
  const user = await requireUser();
  const staff = isStaff(user.role);
  const { key } = await params;
  const ticket = await getTicketByKey(key);
  if (!ticket) notFound();

  // Requesters can edit only their own tickets while still Open.
  if (!staff && !(ticket.reporter_id === user.id && ticket.status === "open")) {
    redirect(`/tickets/${ticket.ticket_key}`);
  }

  const [staffOptions, seriesOptions, priorities] = await Promise.all([
    staff ? getStaffOptions() : Promise.resolve([]),
    staff ? getSeriesOptions() : Promise.resolve([]),
    getPrioritySettings(),
  ]);
  const priorityHours = Object.fromEntries(
    priorities.map((p) => [p.priority, Number(p.target_hours)]),
  ) as Record<TicketPriority, number>;

  // Keep the ticket's current (possibly inactive) series selectable
  if (
    ticket.series_id &&
    !seriesOptions.some((s) => s.id === ticket.series_id)
  ) {
    seriesOptions.unshift({
      id: ticket.series_id,
      title: ticket.series_title ?? "Current issue",
      occurrence_count: ticket.series_occurrence_count ?? 0,
    });
  }

  return (
    <div className="max-w-3xl">
      <PageHeader
        title={`Edit ${ticket.ticket_key}`}
        description={ticket.title}
      />
      <Card>
        <CardBody className="p-5 sm:p-6">
          <TicketForm
            action={updateTicket.bind(null, ticket.id)}
            mode="edit"
            isStaff={staff}
            staff={staffOptions}
            series={seriesOptions}
            priorityHours={priorityHours}
            defaults={{
              title: ticket.title,
              description: ticket.description,
              priority: ticket.priority,
              status: ticket.status,
              assignee_id: ticket.assignee_id,
              series_id: ticket.series_id,
              is_recurring: ticket.is_recurring,
              target_overridden: ticket.target_overridden,
              target_at: ticket.target_at,
            }}
            cancelHref={`/tickets/${ticket.ticket_key}`}
          />
        </CardBody>
      </Card>
    </div>
  );
}
