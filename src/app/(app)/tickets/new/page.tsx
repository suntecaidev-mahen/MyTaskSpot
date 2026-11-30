import type { Metadata } from "next";
import { createTicket } from "@/actions/tickets";
import { isStaff, requireUser } from "@/lib/auth";
import {
  getPrioritySettings,
  getSeriesOptions,
  getStaffOptions,
} from "@/lib/data/tickets";
import { Card, CardBody, PageHeader } from "@/components/ui/card";
import { TicketForm } from "@/components/tickets/ticket-form";
import type { TicketPriority } from "@/types/database";

export const metadata: Metadata = { title: "New ticket" };

export default async function NewTicketPage({
  searchParams,
}: PageProps<"/tickets/new">) {
  const user = await requireUser();
  const staff = isStaff(user.role);
  const sp = await searchParams;
  const seriesId = typeof sp.series === "string" ? sp.series : null;

  const [staffOptions, seriesOptions, priorities] = await Promise.all([
    staff ? getStaffOptions() : Promise.resolve([]),
    staff ? getSeriesOptions() : Promise.resolve([]),
    getPrioritySettings(),
  ]);
  const priorityHours = Object.fromEntries(
    priorities.map((p) => [p.priority, Number(p.target_hours)]),
  ) as Record<TicketPriority, number>;

  return (
    <div className="max-w-3xl">
      <PageHeader
        title="New ticket"
        description={
          staff
            ? "Log an issue or a piece of work. The target time is set from the priority unless you choose one."
            : "Tell us what's wrong. We'll aim to respond within the target time for the priority you choose."
        }
      />
      <Card>
        <CardBody className="p-5 sm:p-6">
          <TicketForm
            action={createTicket}
            mode="create"
            isStaff={staff}
            staff={staffOptions}
            series={seriesOptions}
            priorityHours={priorityHours}
            defaults={{ series_id: seriesId }}
            cancelHref="/tickets"
          />
        </CardBody>
      </Card>
    </div>
  );
}
