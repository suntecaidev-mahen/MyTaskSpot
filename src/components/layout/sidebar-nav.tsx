"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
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
  tickets: Ticket,
  plus: Plus,
  recurring: Repeat,
  users: Users,
  settings: Settings,
  mail: Mail,
  report: FileBarChart,
  profile: UserRound,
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
}: {
  sections: NavSection[];
  onNavigate?: () => void;
}) {
  const pathname = usePathname();

  return (
    <nav aria-label="Main" className="space-y-6">
      {sections.map((section, i) => (
        <div key={section.title ?? i}>
          {section.title && (
            <p className="text-muted mb-2 px-3 text-xs font-semibold tracking-wide uppercase">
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
                      "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                      active
                        ? "bg-brand-50 text-brand-700"
                        : "text-muted hover:bg-page hover:text-ink",
                    )}
                  >
                    <Icon className="size-4.5 shrink-0" aria-hidden="true" />
                    {item.label}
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
