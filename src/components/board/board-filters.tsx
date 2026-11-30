"use client";

import { useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Search, X } from "lucide-react";
import type { BoardFilters as Filters } from "@/lib/data/board";
import type { StaffOption } from "@/lib/data/tickets";
import { PRIORITIES, PRIORITY_LABELS } from "@/lib/labels";
import { cn } from "@/lib/utils";

const pill =
  "h-9 cursor-pointer appearance-none rounded-full border bg-surface bg-[length:14px] bg-[right_10px_center] bg-no-repeat pr-8 pl-4 text-sm font-semibold text-ink shadow-sm hover:border-blue-300 focus:outline-2 focus:outline-brand-600";
// small chevron for the native selects
const chevron = {
  backgroundImage:
    "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20' fill='%230f172a'%3E%3Cpath d='M5 7l5 6 5-6z'/%3E%3C/svg%3E\")",
};

/** One row of pill filters above the board (like a CRM pipeline view). */
export function BoardFilters({
  filters,
  staff,
  showOwner,
}: {
  filters: Filters;
  staff: StaffOption[];
  showOwner: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const [q, setQ] = useState(filters.q);

  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    start(() => router.replace(`${pathname}?${next.toString()}`, { scroll: false }));
  };

  const any =
    filters.owner || filters.created || filters.activity || filters.priority || filters.q;

  const select = (
    key: keyof Filters,
    label: string,
    options: [string, string][],
  ) => (
    <select
      aria-label={label}
      value={filters[key]}
      onChange={(e) => set(key, e.target.value)}
      style={chevron}
      className={cn(
        pill,
        filters[key]
          ? "border-brand-600 bg-brand-50 text-brand-700"
          : "border-line",
      )}
    >
      <option value="">{label}</option>
      {options.map(([v, l]) => (
        <option key={v} value={v}>
          {label}: {l}
        </option>
      ))}
    </select>
  );

  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-2 transition-opacity",
        pending && "opacity-60",
      )}
    >
      {showOwner &&
        select("owner", "Ticket owner", [
          ["me", "Me"],
          ["unassigned", "Unassigned"],
          ...staff.map(
            (s) =>
              [s.id, `${s.full_name || s.email}${s.support_level ? ` (${s.support_level})` : ""}`] as [string, string],
          ),
        ])}
      {select("created", "Create date", [
        ["1", "Today"],
        ["7", "Last 7 days"],
        ["30", "Last 30 days"],
        ["90", "Last 90 days"],
      ])}
      {select("activity", "Last activity", [
        ["1", "Last 24 hours"],
        ["7", "Last 7 days"],
        ["stale", "No activity 7+ days"],
      ])}
      {select(
        "priority",
        "Priority",
        PRIORITIES.map((p) => [p, `${p} ${PRIORITY_LABELS[p]}`] as [string, string]),
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          set("q", q.trim());
        }}
        className="relative"
      >
        <Search
          className="text-muted pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
          aria-hidden="true"
        />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search title or MTS-…"
          aria-label="Search tickets"
          className="border-line bg-surface h-9 w-56 rounded-full border pr-3 pl-9 text-sm shadow-sm focus:outline-2 focus:outline-brand-600"
        />
      </form>

      {any && (
        <button
          type="button"
          onClick={() => {
            setQ("");
            start(() => router.replace(pathname, { scroll: false }));
          }}
          className="text-muted hover:text-ink inline-flex h-9 items-center gap-1 rounded-full px-3 text-sm font-medium hover:bg-white"
        >
          <X className="size-4" aria-hidden="true" />
          Clear
        </button>
      )}
    </div>
  );
}
