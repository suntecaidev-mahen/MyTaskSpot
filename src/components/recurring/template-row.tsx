"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { runTemplateNow, setTemplateActive } from "@/actions/recurring";
import { PriorityBadge } from "@/components/tickets/badges";
import { LocalTime } from "@/components/ui/local-time";
import { describeSchedule } from "@/lib/schedule";
import type { TemplateWithNames } from "@/lib/data/recurring";

export function TemplateRow({
  t,
  showSeries = false,
}: {
  t: TemplateWithNames;
  showSeries?: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();

  const run = (fn: () => Promise<{ error?: string } | void>) =>
    start(async () => {
      setError(undefined);
      const res = await fn();
      if (res && res.error) setError(res.error);
      else router.refresh();
    });

  return (
    <li className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <PriorityBadge priority={t.priority} />
          <Link
            href={`/recurring/templates/${t.id}`}
            className="text-ink hover:text-brand-700 font-medium"
          >
            {t.title}
          </Link>
          {!t.is_active && (
            <span className="bg-page text-muted ring-line rounded px-1.5 py-0.5 text-xs font-medium ring-1">
              Paused
            </span>
          )}
        </div>
        <p className="text-muted mt-1 text-sm">{describeSchedule(t)}</p>
        <p className="text-muted mt-0.5 text-xs">
          {t.is_active ? (
            <>
              Next: <LocalTime iso={t.next_run_at} />
            </>
          ) : (
            "Not scheduled"
          )}
          {" · "}
          {t.assignee_name ?? "Round-robin / unassigned"}
          {showSeries && t.series_title && (
            <>
              {" · "}
              <Link
                href={`/recurring/${t.series_id}`}
                className="hover:text-ink"
              >
                {t.series_title}
              </Link>
            </>
          )}
        </p>
        {error && <p className="text-danger-600 mt-1 text-xs">{error}</p>}
      </div>
      <div className="flex shrink-0 gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() => run(() => runTemplateNow(t.id))}
          className="border-line text-ink hover:bg-page rounded-lg border px-3 py-1.5 text-sm font-medium disabled:opacity-60"
        >
          Create ticket now
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => run(() => setTemplateActive(t.id, !t.is_active))}
          className="border-line text-ink hover:bg-page rounded-lg border px-3 py-1.5 text-sm font-medium disabled:opacity-60"
        >
          {t.is_active ? "Pause" : "Resume"}
        </button>
      </div>
    </li>
  );
}
