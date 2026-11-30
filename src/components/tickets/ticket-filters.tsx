"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Search, X } from "lucide-react";
import { Input, Select } from "@/components/ui/form";
import {
  PRIORITIES,
  PRIORITY_LABELS,
  STATUSES,
  STATUS_LABELS,
} from "@/lib/labels";
import type { StaffOption, TicketFilters as Filters } from "@/lib/data/tickets";

type Props = {
  filters: Filters;
  staff: StaffOption[];
  showAssignee: boolean;
};

/** Filter bar. All state lives in the URL so views can be bookmarked and shared. */
export function TicketFilters({ filters, staff, showAssignee }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [q, setQ] = useState(filters.q);
  const debounce = useRef<ReturnType<typeof setTimeout>>(undefined);

  function update(changes: Record<string, string>) {
    const params = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(changes)) {
      if (v) params.set(k, v);
      else params.delete(k);
    }
    params.delete("page");
    startTransition(() =>
      router.replace(`${pathname}?${params.toString()}`, { scroll: false }),
    );
  }

  useEffect(() => () => clearTimeout(debounce.current), []);

  const onSearch = (value: string) => {
    setQ(value);
    clearTimeout(debounce.current);
    debounce.current = setTimeout(() => update({ q: value.trim() }), 350);
  };

  const hasFilters =
    filters.q ||
    filters.status !== "active" ||
    filters.priority ||
    filters.assignee ||
    filters.recurring ||
    filters.due;

  return (
    <div className="space-y-3" aria-busy={pending}>
      <div className="relative">
        <Search
          className="text-muted pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
          aria-hidden="true"
        />
        <Input
          type="search"
          value={q}
          onChange={(e) => onSearch(e.target.value)}
          placeholder="Search by title, description or ticket number (e.g. MTS-0042)"
          aria-label="Search tickets"
          className="pl-9"
        />
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:flex lg:flex-wrap lg:items-center">
        <Select
          aria-label="Status"
          value={filters.status}
          onChange={(e) =>
            update({
              status: e.target.value === "active" ? "" : e.target.value,
            })
          }
          className="lg:w-40"
        >
          <option value="active">Active (not resolved)</option>
          <option value="all">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABELS[s]}
            </option>
          ))}
        </Select>

        <Select
          aria-label="Priority"
          value={filters.priority}
          onChange={(e) => update({ priority: e.target.value })}
          className="lg:w-36"
        >
          <option value="">All priorities</option>
          {PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {p} · {PRIORITY_LABELS[p]}
            </option>
          ))}
        </Select>

        {showAssignee && (
          <Select
            aria-label="Assignee"
            value={filters.assignee}
            onChange={(e) => update({ assignee: e.target.value })}
            className="lg:w-44"
          >
            <option value="">Anyone</option>
            <option value="me">Assigned to me</option>
            <option value="unassigned">Unassigned</option>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.full_name || s.email}
              </option>
            ))}
          </Select>
        )}

        <Select
          aria-label="Target"
          value={filters.due}
          onChange={(e) => update({ due: e.target.value })}
          className="lg:w-36"
        >
          <option value="">Any target</option>
          <option value="overdue">Overdue</option>
          <option value="due_soon">Due soon</option>
        </Select>

        <Select
          aria-label="Sort by"
          value={filters.sort}
          onChange={(e) =>
            update({ sort: e.target.value === "target" ? "" : e.target.value })
          }
          className="lg:w-44"
        >
          <option value="target">Sort: Target (soonest)</option>
          <option value="priority">Sort: Priority</option>
          <option value="created">Sort: Newest</option>
          <option value="updated">Sort: Recently updated</option>
        </Select>

        <label className="border-line bg-surface flex h-10 items-center gap-2 rounded-lg border px-3 text-sm">
          <input
            type="checkbox"
            checked={filters.recurring}
            onChange={(e) => update({ recurring: e.target.checked ? "1" : "" })}
            className="accent-brand-600"
          />
          Recurring only
        </label>

        {hasFilters && (
          <button
            type="button"
            onClick={() => {
              setQ("");
              startTransition(() =>
                router.replace(pathname, { scroll: false }),
              );
            }}
            className="text-muted hover:bg-page hover:text-ink flex h-10 items-center gap-1 rounded-lg px-3 text-sm font-medium"
          >
            <X className="size-4" aria-hidden="true" />
            Clear
          </button>
        )}
      </div>
    </div>
  );
}
