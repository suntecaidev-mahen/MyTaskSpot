import type { Metadata } from "next";
import { Plus } from "lucide-react";
import { isStaff, requireUser } from "@/lib/auth";
import { getBoardTickets, parseBoardFilters } from "@/lib/data/board";
import { getStaffOptions } from "@/lib/data/tickets";
import { Alert } from "@/components/ui/alert";
import { LinkButton } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/card";
import { BoardFilters } from "@/components/board/board-filters";
import { TicketBoard } from "@/components/board/ticket-board";

export const metadata: Metadata = { title: "Support board" };

export default async function BoardPage({ searchParams }: PageProps<"/board">) {
  const user = await requireUser();
  const staff = isStaff(user.role);
  const filters = parseBoardFilters(await searchParams);
  // eslint-disable-next-line react-hooks/purity -- server render time for "open for" / "ago" labels
  const serverNow = Date.now();

  let data: Awaited<ReturnType<typeof getBoardTickets>> | null = null;
  let loadError: string | null = null;
  try {
    data = await getBoardTickets(filters, user.id, serverNow);
  } catch (e) {
    loadError = e instanceof Error ? e.message : "Could not load the board.";
  }
  const staffOptions = staff ? await getStaffOptions() : [];

  return (
    <>
      <PageHeader
        title="Support board"
        description={
          staff
            ? "L1 Customer Service → L2 Digital & Application → L3 Backend Development. Drag a card to another bucket (or use ⬆) to escalate with a handover note, or into the Closed Bucket (or use ✓) to close it."
            : "Where each of your tickets is in the support process."
        }
        actions={
          <LinkButton href="/tickets/new">
            <Plus className="size-4" aria-hidden="true" />
            New ticket
          </LinkButton>
        }
      />

      <div className="mb-4">
        <BoardFilters filters={filters} staff={staffOptions} showOwner={staff} />
      </div>

      {loadError || !data ? (
        <Alert tone="warning">
          The board needs the database update <strong>011_support_levels.sql</strong>.
          Run it in the Supabase SQL Editor (after 009 and 010), then reload this page.
          <span className="mt-1 block text-xs opacity-80">{loadError}</span>
        </Alert>
      ) : (
        <>
          {data.truncated && (
            <Alert tone="info" className="mb-4">
              Showing the first 600 active tickets. Use the filters to narrow it down.
            </Alert>
          )}
          <TicketBoard
            active={data.active}
            resolved={data.resolved}
            closed={data.closed}
            staff={staffOptions}
            canEscalate={staff}
            serverNow={serverNow}
          />
        </>
      )}
    </>
  );
}
