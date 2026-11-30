import type {
  TicketPriority,
  TicketStatus,
  UserRole,
  TicketSource,
} from "@/types/database";

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: "Admin",
  agent: "Customer Service",
  requester: "Requester",
};

export const PRIORITY_LABELS: Record<TicketPriority, string> = {
  P0: "High",
  P1: "Medium",
  P2: "Low",
};

export const PRIORITIES: TicketPriority[] = ["P0", "P1", "P2"];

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

export const SOURCE_LABELS: Record<TicketSource, string> = {
  web: "Web",
  email: "Email",
  recurring: "Scheduled",
};
