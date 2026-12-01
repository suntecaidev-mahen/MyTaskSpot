import type { Metadata } from "next";
import { createTicket } from "@/actions/tickets";
import { isStaff, requireUser } from "@/lib/auth";
import {
  getPrioritySettings,
  getSeriesOptions,
  getStaffOptions,
} from "@/lib/data/tickets";
import { slaSummaries } from "@/lib/sla";
import { getCustomer } from "@/lib/data/customers";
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

  const customerId = staff && typeof sp.customer === "string" ? sp.customer : null;
  const [staffOptions, seriesOptions, priorities, customer] = await Promise.all([
    staff ? getStaffOptions() : Promise.resolve([]),
    staff ? getSeriesOptions() : Promise.resolve([]),
    getPrioritySettings(),
    customerId ? getCustomer(customerId).catch(() => null) : Promise.resolve(null),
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
      {customer && (
        <div className="mb-4 flex items-center gap-3 rounded-2xl bg-violet-50 px-4 py-3 text-sm ring-1 ring-violet-200">
          <span className="text-violet-900">
            For customer <strong>{customer.name || customer.email}</strong> ({customer.email}). They&apos;ll receive the
            ticket emails.
          </span>
        </div>
      )}
      <Card>
        <CardBody className="p-5 sm:p-6">
          <TicketForm
            contactId={customer?.id ?? null}
            action={createTicket}
            mode="create"
            isStaff={staff}
            staff={staffOptions}
            series={seriesOptions}
            sla={slaSummaries(priorities)}
            defaults={{ series_id: seriesId, is_recurring: Boolean(seriesId) }}
            cancelHref={customer ? `/customers/${customer.id}` : "/tickets"}
          />
        </CardBody>
      </Card>
    </div>
  );
}
