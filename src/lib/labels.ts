import type {
  TicketPriority,
  TicketStatus,
  UserRole,
  TicketSource,
  SupportLevel,
} from "@/types/database";

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: "Admin",
  agent: "Customer Service",
  requester: "Requester",
};

export const PRIORITY_LABELS: Record<TicketPriority, string> = {
  P0: "Critical",
  P1: "Urgent",
  P2: "Medium",
  P3: "Low",
};

/** One-line meaning of each level (from the SLA). */
export const PRIORITY_HINTS: Record<TicketPriority, string> = {
  P0: "Business/operations down, no workaround",
  P1: "Major function severely impaired, workaround available",
  P2: "Partial, non-critical loss of function",
  P3: "Cosmetic / few users affected, workaround available",
};

export const PRIORITIES: TicketPriority[] = ["P0", "P1", "P2", "P3"];

export const ISSUE_TYPE_LABEL = (isRecurring: boolean) =>
  isRecurring ? "Recurring" : "First time";

export const STATUS_LABELS: Record<TicketStatus, string> = {
  open: "Open",
  in_progress: "In Progress",
  on_hold: "On Hold",
  resolved: "Resolved",
  closed: "Closed",
};

export const STATUSES: TicketStatus[] = [
  "open",
  "in_progress",
  "on_hold",
  "resolved",
  "closed",
];

export const SUPPORT_LEVELS: SupportLevel[] = ["L1", "L2", "L3"];

/** Team that works each support bucket. */
export const SUPPORT_TEAMS: Record<SupportLevel, string> = {
  L1: "Customer Service",
  L2: "Digital & Application",
  L3: "Backend Development",
};

export const levelLabel = (l: SupportLevel) => `${l} · ${SUPPORT_TEAMS[l]}`;

export const SOURCE_LABELS: Record<TicketSource, string> = {
  web: "Web",
  email: "Email",
  recurring: "Scheduled",
  chat: "Live chat",
};
