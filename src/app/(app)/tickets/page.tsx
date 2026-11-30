import type { Metadata } from "next";
import { Plus } from "lucide-react";
import { isStaff, requireUser } from "@/lib/auth";
import {
  PAGE_SIZE,
  getDueSoonRatio,
  getStaffOptions,
  listTickets,
  parseTicketFilters,
} from "@/lib/data/tickets";
import { Alert } from "@/components/ui/alert";
import { LinkButton } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/card";
import { Pagination } from "@/components/ui/pagination";
import { TicketFilters } from "@/components/tickets/ticket-filters";
import { TicketList } from "@/components/tickets/ticket-list";

export const metadata: Metadata = { title: "Tickets" };

export default async function TicketsPage({
  searchParams,
}: PageProps<"/tickets">) {
  const user = await requireUser();
  const staff = isStaff(user.role);
  const sp = await searchParams;
  const filters = parseTicketFilters(sp);

  const [{ tickets, total }, staffOptions, ratio] = await Promise.all([
    listTickets(filters, user.id),
    staff ? getStaffOptions() : Promise.resolve([]),
    getDueSoonRatio(),
  ]);
  // eslint-disable-next-line react-hooks/purity -- server render time, passed to the live countdowns
  const serverNow = Date.now();

  return (
    <>
      {sp.deleted && (
        <Alert tone="success" className="mb-6">
          Ticket deleted.
        </Alert>
      )}
      <PageHeader
        title={staff ? "Tickets" : "My tickets"}
        description={
          staff
            ? "All issue tickets and work tasks."
            : "Tickets you have raised."
        }
        actions={
          <LinkButton href="/tickets/new">
            <Plus className="size-4" aria-hidden="true" />
            New ticket
          </LinkButton>
        }
      />
      <div className="mb-4">
        <TicketFilters
          filters={filters}
          staff={staffOptions}
          showAssignee={staff}
        />
      </div>
      <TicketList
        tickets={tickets}
        dueSoonRatio={ratio}
        serverNow={serverNow}
        showAssignee={staff}
        emptyMessage={
          staff || filters.q || filters.status !== "active"
            ? "No tickets match these filters."
            : "You have no open tickets. Use “New ticket” to raise one."
        }
      />
      <Pagination
        page={filters.page}
        pageSize={PAGE_SIZE}
        total={total}
        params={sp}
        basePath="/tickets"
      />
    </>
  );
}
