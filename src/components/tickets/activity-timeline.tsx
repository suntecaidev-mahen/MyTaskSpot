import type { ReactNode } from "react";
import { LocalTime } from "@/components/ui/local-time";
import { PRIORITY_LABELS, SOURCE_LABELS, STATUS_LABELS } from "@/lib/labels";
import type { ActivityWithActor } from "@/lib/data/comments";
import type {
  TicketPriority,
  TicketSource,
  TicketStatus,
} from "@/types/database";

const status = (v: string | null) =>
  v ? (STATUS_LABELS[v as TicketStatus] ?? v) : "—";
const priority = (v: string | null) =>
  v ? `${v} (${PRIORITY_LABELS[v as TicketPriority] ?? ""})` : "—";
const B = ({ children }: { children: ReactNode }) => (
  <span className="text-ink font-medium">{children}</span>
);

function describe(a: ActivityWithActor): ReactNode {
  switch (a.action) {
    case "created":
      return (
        <>
          created this ticket
          {a.new_value && a.new_value !== "web" && (
            <>
              {" "}
              via {SOURCE_LABELS[a.new_value as TicketSource] ?? a.new_value}
            </>
          )}
        </>
      );
    case "status_changed":
      return (
        <>
          changed status from <B>{status(a.old_value)}</B> to{" "}
          <B>{status(a.new_value)}</B>
        </>
      );
    case "priority_changed":
      return (
        <>
          changed priority from <B>{priority(a.old_value)}</B> to{" "}
          <B>{priority(a.new_value)}</B>
        </>
      );
    case "assigned":
      return a.new_value ? (
        <>
          assigned the ticket to <B>{a.new_value}</B>
        </>
      ) : (
        <>unassigned the ticket</>
      );
    case "target_changed":
      return (
        <>
          changed the target to{" "}
          <B>
            <LocalTime iso={a.new_value} />
          </B>
        </>
      );
    case "series_linked":
      return a.new_value ? (
        <>
          linked this to recurring issue <B>{a.new_value}</B>
        </>
      ) : (
        <>removed the recurring-issue link</>
      );
    case "updated":
      return a.field === "title" ? (
        <>
          renamed the ticket to <B>{a.new_value}</B>
        </>
      ) : (
        <>edited the {a.field ?? "ticket"}</>
      );
    case "commented":
      return <>replied</>;
    case "internal_note":
      return <>added an internal note</>;
    case "level_changed": {
      const up = (a.new_value ?? "") > (a.old_value ?? "");
      return (
        <>
          {up ? "escalated the ticket" : "moved the ticket back"} from{" "}
          <B>{a.old_value}</B> to <B>{a.new_value}</B>
        </>
      );
    }
    case "workaround_provided":
      return <>marked a workaround as provided (initial resolution)</>;
    case "cc_changed":
      return a.new_value ? (
        <>
          set CC to <B>{a.new_value}</B>
        </>
      ) : (
        <>removed all CC addresses</>
      );
    default:
      return <>{a.action.replace(/_/g, " ")}</>;
  }
}

/** "Who changed what and when", newest first. */
export function ActivityTimeline({
  activity,
}: {
  activity: ActivityWithActor[];
}) {
  if (activity.length === 0)
    return <p className="text-muted text-sm">No activity yet.</p>;

  return (
    <ol className="border-line relative space-y-4 border-l pl-5">
      {activity.map((a) => (
        <li key={a.id} className="relative text-sm">
          <span
            aria-hidden="true"
            className="border-surface bg-line absolute top-1.5 -left-[25px] size-2.5 rounded-full border-2"
          />
          <p className="text-muted">
            <B>
              {a.actorName ??
                (a.action === "commented" && a.new_value
                  ? a.new_value
                  : "System")}
            </B>{" "}
            {describe(a)}
          </p>
          <p className="text-muted mt-0.5 text-xs">
            <LocalTime iso={a.created_at} />
          </p>
        </li>
      ))}
    </ol>
  );
}
