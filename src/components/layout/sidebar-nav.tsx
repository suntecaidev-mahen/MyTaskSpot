"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Columns3,
  MessagesSquare,
  UsersRound,
  Contact,
  Ticket,
  Plus,
  Repeat,
  Users,
  Settings,
  Mail,
  FileBarChart,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { NavIconName, NavSection } from "./nav-items";

const ICONS: Record<NavIconName, LucideIcon> = {
  dashboard: LayoutDashboard,
  board: Columns3,
  chat: MessagesSquare,
  team: UsersRound,
  customers: Contact,
  tickets: Ticket,
  plus: Plus,
  recurring: Repeat,
  users: Users,
  settings: Settings,
  mail: Mail,
  report: FileBarChart,
  profile: UserRound,
};

/** Each menu item gets its own colour chip. */
const CHIP: Record<NavIconName, string> = {
  dashboard: "from-sky-400 to-blue-600",
  board: "from-teal-400 to-cyan-600",
  chat: "from-lime-400 to-emerald-600",
  team: "from-violet-400 to-fuchsia-600",
  customers: "from-orange-400 to-pink-600",
  tickets: "from-indigo-400 to-violet-600",
  plus: "from-rose-400 to-red-600",
  recurring: "from-fuchsia-400 to-purple-600",
  report: "from-emerald-400 to-teal-600",
  users: "from-cyan-400 to-sky-600",
  settings: "from-amber-400 to-orange-600",
  mail: "from-pink-400 to-rose-600",
  profile: "from-slate-400 to-slate-600",
};

function isActive(pathname: string, href: string) {
  if (href === "/tickets") {
    // "Tickets" is active on list + detail pages, but not on "New ticket".
    return (
      pathname === "/tickets" ||
      (pathname.startsWith("/tickets/") && pathname !== "/tickets/new")
    );
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function SidebarNav({
  sections,
  onNavigate,
  badges = {},
}: {
  sections: NavSection[];
  onNavigate?: () => void;
  /** href -> count shown as a red bubble (e.g. unread chats) */
  badges?: Record<string, number>;
}) {
  const pathname = usePathname();

  return (
    <nav aria-label="Main" className="space-y-6">
      {sections.map((section, i) => (
        <div key={section.title ?? i}>
          {section.title && (
            <p className="mb-2 px-3 text-xs font-semibold tracking-wide text-blue-200/60 uppercase">
              {section.title}
            </p>
          )}
          <ul className="space-y-1">
            {section.items.map((item) => {
              const Icon = ICONS[item.icon];
              const active = isActive(pathname, item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex items-center gap-3 rounded-xl px-2.5 py-2 text-sm font-medium transition-colors",
                      active
                        ? "bg-white/15 text-white shadow-inner ring-1 ring-white/20"
                        : "text-blue-100/80 hover:bg-white/10 hover:text-white",
                    )}
                  >
                    <span
                      className={cn(
                        "flex size-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br text-white shadow-sm",
                        CHIP[item.icon],
                      )}
                    >
                      <Icon className="size-4.5" aria-hidden="true" />
                    </span>
                    {item.label}
                    {(badges[item.href] ?? 0) > 0 && (
                      <span
                        className="ml-auto min-w-6 rounded-full bg-rose-500 px-1.5 py-0.5 text-center text-xs font-bold text-white shadow"
                        aria-label={`${badges[item.href]} new`}
                      >
                        {badges[item.href]}
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
