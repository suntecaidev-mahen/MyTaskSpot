"use client";

import { useCallback, useState } from "react";
import { ArrowUpCircle, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LocalTime } from "@/components/ui/local-time";
import { LEVEL_STYLES } from "@/components/tickets/badges";
import {
  EscalateDialog,
  type EscalateTarget,
} from "@/components/tickets/escalate-dialog";
import type { StaffOption } from "@/lib/data/tickets";
import { SUPPORT_LEVELS, SUPPORT_TEAMS } from "@/lib/labels";
import { cn } from "@/lib/utils";

/** L1 → L2 → L3 stepper with the Escalate button (ticket sidebar). */
export function SupportLevelCard({
  ticket,
  escalatedAt,
  staff,
  canEscalate,
}: {
  ticket: EscalateTarget;
  escalatedAt: string | null;
  staff: StaffOption[];
  canEscalate: boolean;
}) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const idx = SUPPORT_LEVELS.indexOf(ticket.support_level);

  return (
    <div>
      <ol className="space-y-2">
        {SUPPORT_LEVELS.map((l, i) => {
          const current = i === idx;
          const passed = i < idx;
          return (
            <li
              key={l}
              className={cn(
                "flex items-center gap-3 rounded-xl px-3 py-2 text-sm",
                current ? "bg-gradient-to-r text-white shadow-md" : "text-muted",
                current && LEVEL_STYLES[l].head,
              )}
            >
              <span
                className={cn(
                  "flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                  current
                    ? "bg-white/25 text-white"
                    : passed
                      ? "bg-emerald-100 text-emerald-700"
                      : "bg-slate-100 text-slate-500",
                )}
              >
                {passed ? <Check className="size-4" aria-hidden="true" /> : l}
              </span>
              <span className="min-w-0">
                <span className={cn("block font-semibold", !current && "text-ink")}>
                  {l} · {SUPPORT_TEAMS[l]}
                </span>
                {current && escalatedAt && (
                  <span className="block text-xs text-white/85">
                    Since <LocalTime iso={escalatedAt} format="relative" />
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ol>

      {canEscalate && (
        <Button
          variant="secondary"
          size="sm"
          className="mt-4 w-full"
          onClick={() => setOpen(true)}
        >
          <ArrowUpCircle className="size-4 text-violet-600" aria-hidden="true" />
          {idx < SUPPORT_LEVELS.length - 1
            ? `Escalate to ${SUPPORT_LEVELS[idx + 1]}`
            : "Move to another level"}
        </Button>
      )}

      {open && <EscalateDialog ticket={ticket} staff={staff} onClose={close} />}
    </div>
  );
}
