import type { Metadata } from "next";
import { createTicket } from "@/actions/tickets";
import { isStaff, requireUser } from "@/lib/auth";
import {
  getPrioritySettings,
  getSeriesOptions,
  getStaffOptions,
} from "@/lib/data/tickets";
import { slaSummaries } from "@/lib/sla";
import { Card, CardBody, PageHeader } from "@/components/ui/card";
import { TicketForm } from "@/components/tickets/ticket-form";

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

  return (
    <div className="max-w-3xl">
      <PageHeader
        title="New ticket"
        description={
          staff
            ? "Log an issue or a piece of work. SLA deadlines are set from the priority unless you choose a custom target."
            : "Tell us what's wrong. Choose the priority that matches the impact — it sets how quickly we respond."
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
            sla={slaSummaries(priorities)}
            defaults={{ series_id: seriesId, is_recurring: Boolean(seriesId) }}
            cancelHref="/tickets"
          />
        </CardBody>
      </Card>
    </div>
  );
}
