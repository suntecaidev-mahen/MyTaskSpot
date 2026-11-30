"use client";

import { useActionState, useState } from "react";
import { saveSettings } from "@/actions/admin";
import { initialActionState } from "@/actions/types";
import { Alert } from "@/components/ui/alert";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { PRIORITIES, PRIORITY_LABELS } from "@/lib/labels";
import { supportDayMinutes } from "@/lib/sla";
import type {
  AppSettingsRow,
  PrioritySettingRow,
  TicketPriority,
} from "@/types/database";

type Props = {
  priorities: PrioritySettingRow[];
  settings: AppSettingsRow;
};

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MILESTONES = [
  ["response", "Response"],
  ["initial", "Initial resolution"],
  ["final", "Final resolution"],
] as const;

/** Minutes -> { value, unit } using days when it divides evenly into support days. */
function toValueUnit(minutes: number | null, dayMinutes: number) {
  const m = minutes ?? 60;
  if (m >= dayMinutes && m % dayMinutes === 0)
    return { value: m / dayMinutes, unit: "days" };
  return { value: Math.round((m / 60) * 100) / 100, unit: "hours" };
}

function PriorityRow({
  row,
  fe,
}: {
  row: PrioritySettingRow;
  fe: Record<string, string[] | undefined>;
}) {
  const p = row.priority as TicketPriority;
  const [is24x7, set24x7] = useState(row.support_24x7);
  const day = supportDayMinutes(row);
  const errors = [
    fe[`${p}_response`],
    fe[`${p}_initial`],
    fe[`${p}_final`],
    fe[`${p}_hours`],
  ]
    .flat()
    .filter(Boolean);

  return (
    <div className="border-line rounded-lg border p-4">
      <p className="text-ink font-semibold">
        {p} · {PRIORITY_LABELS[p]}
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        {MILESTONES.map(([m, label]) => {
          const d = toValueUnit(row[`${m}_minutes`], day);
          return (
            <div key={m}>
              <label
                className="text-muted mb-1 block text-xs font-medium"
                htmlFor={`${p}_${m}_value`}
              >
                {label}
              </label>
              <div className="flex gap-2">
                <Input
                  id={`${p}_${m}_value`}
                  name={`${p}_${m}_value`}
                  type="number"
                  min={0.25}
                  step={0.25}
                  defaultValue={d.value}
                  className="w-24"
                  aria-invalid={Boolean(fe[`${p}_${m}`])}
                />
                <Select
                  name={`${p}_${m}_unit`}
                  defaultValue={d.unit}
                  aria-label={`${label} unit`}
                  className="w-28"
                >
                  <option value="hours">hours</option>
                  <option value="days">days</option>
                </Select>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-4 space-y-3">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name={`${p}_24x7`}
            checked={is24x7}
            onChange={(e) => set24x7(e.target.checked)}
            className="accent-brand-600"
          />
          24×7 support (clock never stops)
        </label>
        {!is24x7 && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <span className="text-muted">Support hours</span>
            <Input
              type="time"
              name={`${p}_start`}
              defaultValue={row.support_start.slice(0, 5)}
              aria-label="Start time"
              className="w-32"
            />
            <span className="text-muted">to</span>
            <Input
              type="time"
              name={`${p}_end`}
              defaultValue={row.support_end.slice(0, 5)}
              aria-label="End time"
              className="w-32"
            />
            <span className="flex flex-wrap gap-2">
              {DAYS.map((d, i) => (
                <label key={d} className="flex items-center gap-1">
                  <input
                    type="checkbox"
                    name={`${p}_days`}
                    value={i}
                    defaultChecked={row.support_days.includes(i)}
                    className="accent-brand-600"
                  />
                  {d}
                </label>
              ))}
            </span>
          </div>
        )}
      </div>
      {errors.length > 0 && (
        <p className="text-danger-600 mt-2 text-sm">{errors[0]}</p>
      )}
    </div>
  );
}

export function SettingsForm({ priorities, settings }: Props) {
  const [state, action] = useActionState(saveSettings, initialActionState);
  const fe = state.fieldErrors ?? {};
  const rows = PRIORITIES.map((p) =>
    priorities.find((x) => x.priority === p),
  ).filter((r): r is PrioritySettingRow => Boolean(r));

  return (
    <form action={action} className="space-y-6" noValidate>
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.success && <Alert tone="success">{state.success}</Alert>}

      <Card>
        <CardHeader
          title="Service level agreement (SLA)"
          description="Deadlines are counted in support hours only (except 24×7), skipping public holidays. “1 day” = one support day (e.g. 8:30–17:30 = 9 hours). On Hold pauses the clock. Changes apply to new tickets."
        />
        <CardBody className="space-y-4">
          {rows.map((r) => (
            <PriorityRow key={r.priority} row={r} fe={fe} />
          ))}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Time zone for support hours"
              htmlFor="sla_timezone"
              error={fe.sla_timezone}
              hint="e.g. Asia/Singapore"
            >
              <Input
                id="sla_timezone"
                name="sla_timezone"
                defaultValue={settings.sla_timezone ?? "Asia/Singapore"}
              />
            </Field>
            <Field
              label="“Due soon” warning (%)"
              htmlFor="due_soon_percent"
              error={fe.due_soon_percent}
              hint="“Due soon” when this share of the final-resolution window is left."
            >
              <Input
                id="due_soon_percent"
                name="due_soon_percent"
                type="number"
                min={5}
                max={90}
                defaultValue={Math.round(Number(settings.due_soon_ratio) * 100)}
              />
            </Field>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Automatic assignment (round-robin)"
          description="Tickets created without an assignee rotate between active, available Customer Service users."
        />
        <CardBody>
          <fieldset className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <legend className="text-ink mb-2 font-medium">
              Auto-assign tickets that come from:
            </legend>
            {(
              [
                ["email", "Email (client emails)"],
                ["web", "Web form (requesters & staff)"],
                ["recurring", "Scheduled tasks without an assignee"],
              ] as const
            ).map(([value, label]) => (
              <label key={value} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  name="auto_assign_sources"
                  value={value}
                  defaultChecked={settings.auto_assign_sources.includes(value)}
                  className="accent-brand-600"
                />
                {label}
              </label>
            ))}
          </fieldset>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Email to ticket"
          description="Rules for tickets created from incoming client emails."
        />
        <CardBody className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Default priority" htmlFor="email_default_priority">
              <Select
                id="email_default_priority"
                name="email_default_priority"
                defaultValue={settings.email_default_priority}
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p} · {PRIORITY_LABELS[p]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              label="Max new tickets per sender per hour"
              htmlFor="max_tickets_per_sender_per_hour"
              error={fe.max_tickets_per_sender_per_hour}
              hint="Protects against email loops and spam."
            >
              <Input
                id="max_tickets_per_sender_per_hour"
                name="max_tickets_per_sender_per_hour"
                type="number"
                min={1}
                max={1000}
                defaultValue={settings.max_tickets_per_sender_per_hour}
              />
            </Field>
          </div>
          <Field
            label="Urgent keywords → P0 Critical"
            htmlFor="urgent_keywords"
            error={fe.urgent_keywords}
            hint="Comma or line separated. If the subject contains any of these, the ticket is created as P0."
          >
            <Textarea
              id="urgent_keywords"
              name="urgent_keywords"
              rows={2}
              defaultValue={settings.urgent_keywords.join(", ")}
              className="min-h-0"
            />
          </Field>
          <Field
            label="Blocked sender domains"
            htmlFor="blocked_domains"
            error={fe.blocked_domains}
            hint="Emails from these domains are ignored, e.g. spam.example"
          >
            <Textarea
              id="blocked_domains"
              name="blocked_domains"
              rows={2}
              defaultValue={settings.blocked_domains.join(", ")}
              className="min-h-0"
            />
          </Field>
        </CardBody>
      </Card>

      <SubmitButton pendingText="Saving…">Save settings</SubmitButton>
    </form>
  );
}
