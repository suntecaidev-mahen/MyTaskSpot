import type { UserRole } from "@/types/database";

export type NavIconName =
  | "dashboard"
  | "board"
  | "chat"
  | "team"
  | "customers"
  | "tickets"
  | "plus"
  | "recurring"
  | "users"
  | "settings"
  | "mail"
  | "report"
  | "profile";

export type NavItem = {
  href: string;
  label: string;
  icon: NavIconName;
  roles: UserRole[];
};

export type NavSection = { title?: string; items: NavItem[] };

const ALL: UserRole[] = ["admin", "agent", "requester"];
const STAFF: UserRole[] = ["admin", "agent"];
const ADMIN: UserRole[] = ["admin"];

const SECTIONS: NavSection[] = [
  {
    items: [
      { href: "/dashboard", label: "Dashboard", icon: "dashboard", roles: ALL },
      { href: "/board", label: "Support board", icon: "board", roles: ALL },
      { href: "/chats", label: "Live chats", icon: "chat", roles: STAFF },
      { href: "/team-chat", label: "Team chat", icon: "team", roles: ALL },
      { href: "/tickets", label: "Tickets", icon: "tickets", roles: ALL },
      { href: "/customers", label: "Customers", icon: "customers", roles: STAFF },
      { href: "/tickets/new", label: "New ticket", icon: "plus", roles: ALL },
      {
        href: "/recurring",
        label: "Recurring",
        icon: "recurring",
        roles: STAFF,
      },
      { href: "/reports", label: "Reports", icon: "report", roles: ALL },
    ],
  },
  {
    title: "Admin",
    items: [
      {
        href: "/admin/users",
        label: "User Master",
        icon: "users",
        roles: ADMIN,
      },
      {
        href: "/admin/settings",
        label: "Settings",
        icon: "settings",
        roles: ADMIN,
      },
      { href: "/admin/email", label: "Email log", icon: "mail", roles: ADMIN },
    ],
  },
];

export function navForRole(role: UserRole): NavSection[] {
  return SECTIONS.map((s) => ({
    ...s,
    items: s.items.filter((i) => i.roles.includes(role)),
  })).filter((s) => s.items.length > 0);
}
