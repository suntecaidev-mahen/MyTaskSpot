"use client";

import { useActionState } from "react";
import { saveSettings } from "@/actions/admin";
import { initialActionState } from "@/actions/types";
import { Alert } from "@/components/ui/alert";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { PRIORITIES, PRIORITY_LABELS } from "@/lib/labels";
import { formatHours } from "@/lib/target-time";
import type { AppSettingsRow, PrioritySettingRow } from "@/types/database";

type Props = {
  priorities: PrioritySettingRow[];
  settings: AppSettingsRow;
};

export function SettingsForm({ priorities, settings }: Props) {
  const [state, action] = useActionState(saveSettings, initialActionState);
  const fe = state.fieldErrors ?? {};
  const hoursFor = (p: string) =>
    Number(priorities.find((x) => x.priority === p)?.target_hours ?? 24);

  return (
    <form action={action} className="space-y-6" noValidate>
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.success && <Alert tone="success">{state.success}</Alert>}

      <Card>
        <CardHeader
          title="Default target times"
          description="Set automatically when a ticket is created. Can be overridden per ticket. Clock pauses while On Hold."
        />
        <CardBody className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            {PRIORITIES.map((p) => (
              <Field
                key={p}
                label={`${p} · ${PRIORITY_LABELS[p]} (hours)`}
                htmlFor={`hours-${p}`}
                error={fe[p]}
                hint={`Currently ${formatHours(hoursFor(p))}`}
              >
                <Input
                  id={`hours-${p}`}
                  name={p}
                  type="number"
                  min={0.25}
                  max={8760}
                  step={0.25}
                  defaultValue={hoursFor(p)}
                  aria-invalid={Boolean(fe[p])}
                />
              </Field>
            ))}
          </div>
          <Field
            label="“Due soon” warning (%)"
            htmlFor="due_soon_percent"
            error={fe.due_soon_percent}
            hint="A ticket is “due soon” when this share of its target window is left. 25% of a 4-hour target = the last hour."
            className="max-w-xs"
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
            label="Urgent keywords → P0"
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
