"use client";

import { useActionState, useState } from "react";
import { initialActionState, type ActionState } from "@/actions/types";
import { Alert } from "@/components/ui/alert";
import { LinkButton } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import {
  PRIORITIES,
  PRIORITY_HINTS,
  PRIORITY_LABELS,
  ROLE_LABELS,
  STATUSES,
  STATUS_LABELS,
} from "@/lib/labels";
import type { SlaSummary } from "@/lib/sla";
import { cn } from "@/lib/utils";
import type { TicketPriority, TicketStatus } from "@/types/database";
import type { SeriesOption, StaffOption } from "@/lib/data/tickets";

export type TicketFormValues = {
  title: string;
  description: string;
  priority: TicketPriority;
  status: TicketStatus;
  assignee_id: string | null;
  series_id: string | null;
  is_recurring: boolean;
  target_overridden: boolean;
  target_at: string | null;
  cc_emails: string[];
};

type Props = {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  mode: "create" | "edit";
  isStaff: boolean;
  staff: StaffOption[];
  series: SeriesOption[];
  /** SLA per priority (response / initial / final + support hours). */
  sla: Record<TicketPriority, SlaSummary>;
  defaults?: Partial<TicketFormValues>;
  cancelHref: string;
  /** Raise the ticket on behalf of this customer (staff, from a customer profile) */
  contactId?: string | null;
};

/** ISO -> value for <input type="datetime-local"> in the browser's time zone. */
function toLocalInput(iso: string | null | undefined) {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function TicketForm({
  action,
  mode,
  isStaff,
  staff,
  series,
  sla,
  defaults,
  cancelHref,
  contactId,
}: Props) {
  const [state, formAction] = useActionState(action, initialActionState);
  const [priority, setPriority] = useState<TicketPriority>(
    defaults?.priority ?? "P2",
  );
  const [targetMode, setTargetMode] = useState<"default" | "custom">(
    defaults?.target_overridden ? "custom" : "default",
  );
  const [localTarget, setLocalTarget] = useState(() =>
    toLocalInput(defaults?.target_at),
  );
  const targetIso = localTarget ? new Date(localTarget).toISOString() : "";
  const [issueType, setIssueType] = useState<"first_time" | "recurring">(
    defaults?.series_id || defaults?.is_recurring ? "recurring" : "first_time",
  );
  const fe = state.fieldErrors ?? {};
  // Requesters choose the issue type only when raising a ticket.
  const showIssueType = isStaff || mode === "create";

  return (
    <form action={formAction} className="space-y-6" noValidate>
      {contactId && <input type="hidden" name="contact_id" value={contactId} />}
      {state.error && <Alert tone="error">{state.error}</Alert>}

      <Field label="Title" htmlFor="title" error={fe.title}>
        <Input
          id="title"
          name="title"
          required
          maxLength={200}
          defaultValue={defaults?.title}
          placeholder="Short summary, e.g. “Printer on floor 2 is jammed”"
          aria-invalid={Boolean(fe.title)}
          autoFocus={mode === "create"}
        />
      </Field>

      <Field
        label="Description"
        htmlFor="description"
        error={fe.description}
        hint="What happened, who is affected, any error messages."
      >
        <Textarea
          id="description"
          name="description"
          rows={6}
          defaultValue={defaults?.description}
        />
      </Field>

      {showIssueType && (
        <fieldset>
          <legend className="text-ink mb-1.5 block text-sm font-medium">
            Issue type
          </legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {(
              [
                ["first_time", "First time", "This hasn't happened before."],
                [
                  "recurring",
                  "Recurring",
                  "This has happened before / keeps happening.",
                ],
              ] as const
            ).map(([value, label, hint]) => (
              <label
                key={value}
                className={cn(
                  "flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 text-sm transition-colors",
                  issueType === value
                    ? "border-brand-600 bg-brand-50 ring-brand-600 ring-1"
                    : "border-line hover:bg-page",
                )}
              >
                <input
                  type="radio"
                  name="issue_type"
                  value={value}
                  checked={issueType === value}
                  onChange={() => setIssueType(value)}
                  className="accent-brand-600 mt-0.5"
                />
                <span>
                  <span className="font-semibold">{label}</span>
                  <span className="text-muted block text-xs">{hint}</span>
                </span>
              </label>
            ))}
          </div>

          {issueType === "recurring" && isStaff && (
            <Field
              label="Which recurring issue?"
              htmlFor="series_choice"
              error={fe.series_choice}
              hint="Linking counts this ticket as another occurrence of that issue."
              className="mt-3"
            >
              <Select
                id="series_choice"
                name="series_choice"
                defaultValue={
                  defaults?.series_id ??
                  (mode === "edit" && defaults?.is_recurring ? "none" : "new")
                }
              >
                <option value="new">
                  ➕ New recurring issue (named after this ticket)
                </option>
                <option value="none">
                  Not linked yet (just mark as recurring)
                </option>
                {series.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title} ({s.occurrence_count} so far)
                  </option>
                ))}
              </Select>
            </Field>
          )}
          {issueType === "recurring" && !isStaff && (
            <p className="text-muted mt-2 text-xs">
              Thanks — our team will link it to the earlier occurrences.
            </p>
          )}
        </fieldset>
      )}

      {/* Priority - requesters can choose it only when creating */}
      {(isStaff || mode === "create") && (
        <fieldset>
          <legend className="text-ink mb-1.5 block text-sm font-medium">
            Priority (SLA level)
          </legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {PRIORITIES.map((p) => (
              <label
                key={p}
                className={cn(
                  "flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 text-sm transition-colors",
                  priority === p
                    ? "border-brand-600 bg-brand-50 ring-brand-600 ring-1"
                    : "border-line hover:bg-page",
                )}
              >
                <input
                  type="radio"
                  name="priority"
                  value={p}
                  checked={priority === p}
                  onChange={() => setPriority(p)}
                  className="accent-brand-600 mt-0.5"
                />
                <span>
                  <span className="font-semibold">{p}</span> ·{" "}
                  {PRIORITY_LABELS[p]}
                  <span className="text-muted block text-xs">
                    {PRIORITY_HINTS[p]}
                  </span>
                  {sla[p] && (
                    <span className="text-muted mt-1 block text-xs">
                      Response {sla[p].response} · Resolve {sla[p].final} ·{" "}
                      {sla[p].hours}
                    </span>
                  )}
                </span>
              </label>
            ))}
          </div>
          {fe.priority && (
            <p className="text-danger-600 mt-1.5 text-sm">{fe.priority[0]}</p>
          )}
        </fieldset>
      )}
      {!isStaff && mode === "edit" && (
        <input type="hidden" name="priority" value={priority} />
      )}

      {isStaff && (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Status" htmlFor="status" error={fe.status}>
              <Select
                id="status"
                name="status"
                defaultValue={defaults?.status ?? "open"}
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABELS[s]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              label="Assignee"
              htmlFor="assignee_id"
              error={fe.assignee_id}
            >
              <Select
                id="assignee_id"
                name="assignee_id"
                defaultValue={defaults?.assignee_id ?? ""}
              >
                <option value="">Unassigned</option>
                {staff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.full_name || s.email} ({ROLE_LABELS[s.role]}
                    {s.role === "agent" && !s.is_available ? ", away" : ""})
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <fieldset>
            <legend className="text-ink mb-1.5 block text-sm font-medium">
              Final resolution target (SLA)
            </legend>
            <div className="space-y-2">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="target_mode"
                  value="default"
                  checked={targetMode === "default"}
                  onChange={() => setTargetMode("default")}
                  className="accent-brand-600"
                />
                SLA for {priority}: resolve within {sla[priority]?.final} (
                {sla[priority]?.hours})
                <span className="text-muted">— paused while On Hold</span>
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="target_mode"
                  value="custom"
                  checked={targetMode === "custom"}
                  onChange={() => setTargetMode("custom")}
                  className="accent-brand-600"
                />
                Custom date and time
              </label>
              {targetMode === "custom" && (
                <div className="pl-6">
                  <Input
                    type="datetime-local"
                    aria-label="Custom target date and time"
                    value={localTarget}
                    onChange={(e) => setLocalTarget(e.target.value)}
                    className="max-w-xs"
                    aria-invalid={Boolean(fe.target_at)}
                  />
                  <input type="hidden" name="target_at" value={targetIso} />
                  {fe.target_at && (
                    <p className="text-danger-600 mt-1.5 text-sm">
                      {fe.target_at[0]}
                    </p>
                  )}
                </div>
              )}
            </div>
          </fieldset>
        </>
      )}

      <Field
        label="CC — also keep these people updated (optional)"
        htmlFor="cc_emails"
        error={fe.cc_emails}
        hint="Up to 10 email addresses, separated by commas. They'll get an email now and when the status changes, staff reply, or the ticket is resolved."
      >
        <Textarea
          id="cc_emails"
          name="cc_emails"
          rows={2}
          className="min-h-0"
          placeholder="manager@company.com, it-lead@company.com"
          defaultValue={defaults?.cc_emails?.join(", ")}
          aria-invalid={Boolean(fe.cc_emails)}
        />
      </Field>

      <div className="border-line flex flex-wrap items-center gap-3 border-t pt-6">
        <SubmitButton pendingText={mode === "create" ? "Creating…" : "Saving…"}>
          {mode === "create" ? "Create ticket" : "Save changes"}
        </SubmitButton>
        <LinkButton href={cancelHref} variant="secondary">
          Cancel
        </LinkButton>
      </div>
    </form>
  );
}
