"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowDownCircle, ArrowUpCircle, X } from "lucide-react";
import { escalateTicket } from "@/actions/tickets";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Select, Textarea } from "@/components/ui/form";
import { LevelBadge } from "@/components/tickets/badges";
import { SUPPORT_LEVELS, SUPPORT_TEAMS, levelLabel } from "@/lib/labels";
import type { StaffOption } from "@/lib/data/tickets";
import type { SupportLevel } from "@/types/database";

export type EscalateTarget = {
  id: string;
  ticket_key: string;
  title: string;
  support_level: SupportLevel;
};

/**
 * Pop-up to move a ticket to another support level. A handover note is
 * required so the receiving team has all the information.
 */
export function EscalateDialog({
  ticket,
  staff,
  initialLevel,
  onClose,
}: {
  ticket: EscalateTarget;
  staff: StaffOption[];
  /** Pre-selected target (e.g. the column a card was dropped on). */
  initialLevel?: SupportLevel;
  onClose: () => void;
}) {
  const router = useRouter();
  const id = useId();
  const [pending, start] = useTransition();
  const next = SUPPORT_LEVELS[SUPPORT_LEVELS.indexOf(ticket.support_level) + 1];
  const [level, setLevel] = useState<SupportLevel>(
    initialLevel && initialLevel !== ticket.support_level
      ? initialLevel
      : (next ?? "L1"),
  );
  const [assignee, setAssignee] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string>();
  const noteRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    noteRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const up =
    SUPPORT_LEVELS.indexOf(level) > SUPPORT_LEVELS.indexOf(ticket.support_level);
  const team = staff.filter((s) => (s.support_level ?? "L1") === level);
  const others = staff.filter((s) => (s.support_level ?? "L1") !== level);

  const submit = () =>
    start(async () => {
      setError(undefined);
      const res = await escalateTicket({
        ticketId: ticket.id,
        level,
        note,
        assigneeId: assignee,
      });
      if (res.error) setError(res.error);
      else {
        onClose();
        router.refresh();
      }
    });

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={`${id}-title`}
    >
      <div
        className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="bg-surface relative max-h-[95vh] w-full max-w-lg overflow-y-auto rounded-t-2xl shadow-2xl sm:rounded-2xl"
      >
        <div className="bg-hero flex items-start justify-between gap-3 rounded-t-2xl px-5 py-4 text-white">
          <div className="min-w-0">
            <h2 id={`${id}-title`} className="text-lg font-bold">
              {up ? "Escalate ticket" : "Move ticket back"}
            </h2>
            <p className="truncate text-sm text-blue-100">
              {ticket.ticket_key} · {ticket.title}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="-mr-1 rounded-lg p-1.5 text-blue-100 hover:bg-white/15 hover:text-white"
          >
            <X className="size-5" aria-hidden="true" />
            <span className="sr-only">Close</span>
          </button>
        </div>

        <div className="space-y-4 px-5 py-5">
          <div className="flex items-center gap-2 text-sm">
            <span className="text-muted">Now:</span>
            <LevelBadge level={ticket.support_level} showTeam />
          </div>

          <fieldset>
            <legend className="text-ink mb-1.5 text-sm font-medium">
              Move to
            </legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {SUPPORT_LEVELS.map((l) => {
                const current = l === ticket.support_level;
                return (
                  <label
                    key={l}
                    className={`flex cursor-pointer flex-col rounded-xl border-2 px-3 py-2 text-sm transition-colors has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-40 ${
                      level === l
                        ? "border-brand-600 bg-brand-50"
                        : "border-line hover:border-blue-200"
                    }`}
                  >
                    <input
                      type="radio"
                      name="level"
                      value={l}
                      checked={level === l}
                      disabled={current}
                      onChange={() => {
                        setLevel(l);
                        setAssignee("");
                      }}
                      className="sr-only"
                    />
                    <span className="text-ink font-bold">{l}</span>
                    <span className="text-muted text-xs">
                      {SUPPORT_TEAMS[l]}
                      {current && " (now)"}
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <Field
            label="Assign to"
            htmlFor={`${id}-assignee`}
            hint={
              team.length
                ? `Leave on automatic to share work evenly in ${SUPPORT_TEAMS[level]}.`
                : `Nobody is in the ${SUPPORT_TEAMS[level]} team yet. An admin can set teams in User Master.`
            }
          >
            <Select
              id={`${id}-assignee`}
              value={assignee}
              onChange={(e) => setAssignee(e.target.value)}
            >
              <option value="">Automatic (round-robin in {level})</option>
              {team.length > 0 && (
                <optgroup label={levelLabel(level)}>
                  {team.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.full_name || s.email}
                      {!s.is_available ? " (away)" : ""}
                    </option>
                  ))}
                </optgroup>
              )}
              {others.length > 0 && (
                <optgroup label="Other staff">
                  {others.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.full_name || s.email} ({s.support_level ?? "L1"})
                    </option>
                  ))}
                </optgroup>
              )}
            </Select>
          </Field>

          <Field
            label="Handover note (required)"
            htmlFor={`${id}-note`}
            hint="What was checked, what you found, steps to reproduce, screenshots or logs. Internal only: the client never sees this."
          >
            <Textarea
              ref={noteRef}
              id={`${id}-note`}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={10000}
              required
              minLength={5}
              rows={6}
              placeholder={"Checked: …\nFound: …\nNeeds from the next team: …"}
            />
          </Field>

          {error && <Alert tone="error">{error}</Alert>}
        </div>

        <div className="border-line flex flex-wrap justify-end gap-2 border-t bg-slate-50/80 px-5 py-3">
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" disabled={pending || note.trim().length < 5}>
            {up ? (
              <ArrowUpCircle className="size-4" aria-hidden="true" />
            ) : (
              <ArrowDownCircle className="size-4" aria-hidden="true" />
            )}
            {pending ? "Moving…" : `${up ? "Escalate" : "Move"} to ${level}`}
          </Button>
        </div>
      </form>
    </div>
  );
}
