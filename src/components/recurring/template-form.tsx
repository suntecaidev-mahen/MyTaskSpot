"use client";

import { useActionState, useState, useSyncExternalStore } from "react";
import { initialActionState, type ActionState } from "@/actions/types";
import { Alert } from "@/components/ui/alert";
import { LinkButton } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { PRIORITIES, PRIORITY_LABELS, ROLE_LABELS } from "@/lib/labels";
import { WEEKDAYS, describeSchedule } from "@/lib/schedule";
import type {
  RecurrenceFrequency,
  RecurringTemplateRow,
} from "@/types/database";
import type { SeriesOption, StaffOption } from "@/lib/data/tickets";

type Props = {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  template?: RecurringTemplateRow;
  defaultSeriesId?: string | null;
  staff: StaffOption[];
  series: SeriesOption[];
  cancelHref: string;
};

const noop = () => () => {};
const browserTimeZone = () =>
  Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

export function TemplateForm({
  action,
  template,
  defaultSeriesId,
  staff,
  series,
  cancelHref,
}: Props) {
  const [state, formAction] = useActionState(action, initialActionState);
  const fe = state.fieldErrors ?? {};
  // The browser's time zone is the default for new schedules.
  const detectedTz = useSyncExternalStore(noop, browserTimeZone, () => "UTC");
  const [frequency, setFrequency] = useState<RecurrenceFrequency>(
    template?.frequency ?? "weekly",
  );
  const [interval, setIntervalCount] = useState(template?.interval_count ?? 1);
  const [weekday, setWeekday] = useState(template?.weekday ?? 1);
  const [dom, setDom] = useState(template?.day_of_month ?? 1);
  const [time, setTime] = useState(
    template?.time_of_day?.slice(0, 5) ?? "09:00",
  );
  const [tzInput, setTz] = useState<string | null>(template?.timezone ?? null);
  const tz = tzInput ?? detectedTz;

  const zones =
    typeof Intl.supportedValuesOf === "function"
      ? Intl.supportedValuesOf("timeZone")
      : [];
  const zoneOptions = zones.includes(tz) ? zones : [tz, ...zones];

  const unit =
    frequency === "daily" ? "day" : frequency === "weekly" ? "week" : "month";

  return (
    <form action={formAction} className="space-y-6" noValidate>
      {state.error && <Alert tone="error">{state.error}</Alert>}

      <Field
        label="Task title"
        htmlFor="title"
        error={fe.title}
        hint="Used as the title of each generated ticket."
      >
        <Input
          id="title"
          name="title"
          required
          maxLength={200}
          defaultValue={template?.title}
          aria-invalid={Boolean(fe.title)}
        />
      </Field>
      <Field label="Instructions" htmlFor="description" error={fe.description}>
        <Textarea
          id="description"
          name="description"
          rows={4}
          defaultValue={template?.description}
        />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Priority" htmlFor="priority" error={fe.priority}>
          <Select
            id="priority"
            name="priority"
            defaultValue={template?.priority ?? "P1"}
          >
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {p} · {PRIORITY_LABELS[p]}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label="Assign each ticket to"
          htmlFor="assignee_id"
          error={fe.assignee_id}
          hint="Leave as round-robin to rotate between available Customer Service users (if enabled in Settings)."
        >
          <Select
            id="assignee_id"
            name="assignee_id"
            defaultValue={template?.assignee_id ?? ""}
          >
            <option value="">Round-robin / unassigned</option>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.full_name || s.email} ({ROLE_LABELS[s.role]})
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <Field
        label="Recurring issue (groups the generated tickets)"
        htmlFor="series_id"
        hint="Leave as “New” to create one named after this task."
      >
        <Select
          id="series_id"
          name="series_id"
          defaultValue={template?.series_id ?? defaultSeriesId ?? ""}
        >
          <option value="">New recurring issue</option>
          {series.map((s) => (
            <option key={s.id} value={s.id}>
              {s.title}
            </option>
          ))}
        </Select>
      </Field>

      <fieldset className="border-line rounded-lg border p-4">
        <legend className="text-ink px-1 text-sm font-medium">Schedule</legend>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Repeats" htmlFor="frequency" error={fe.frequency}>
            <Select
              id="frequency"
              name="frequency"
              value={frequency}
              onChange={(e) =>
                setFrequency(e.target.value as RecurrenceFrequency)
              }
            >
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
            </Select>
          </Field>
          <Field
            label={`Every … ${unit}(s)`}
            htmlFor="interval_count"
            error={fe.interval_count}
          >
            <Input
              id="interval_count"
              name="interval_count"
              type="number"
              min={1}
              max={365}
              value={interval}
              onChange={(e) => setIntervalCount(Number(e.target.value) || 1)}
            />
          </Field>
          {frequency === "weekly" && (
            <Field label="On" htmlFor="weekday" error={fe.weekday}>
              <Select
                id="weekday"
                name="weekday"
                value={weekday}
                onChange={(e) => setWeekday(Number(e.target.value))}
              >
                {WEEKDAYS.map((d, i) => (
                  <option key={d} value={i}>
                    {d}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          {frequency === "monthly" && (
            <Field
              label="Day of month"
              htmlFor="day_of_month"
              error={fe.day_of_month}
              hint="29–31 use the last day in shorter months."
            >
              <Input
                id="day_of_month"
                name="day_of_month"
                type="number"
                min={1}
                max={31}
                value={dom}
                onChange={(e) => setDom(Number(e.target.value) || 1)}
              />
            </Field>
          )}
          <Field label="At" htmlFor="time_of_day" error={fe.time_of_day}>
            <Input
              id="time_of_day"
              name="time_of_day"
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              required
            />
          </Field>
          <Field
            label="Time zone"
            htmlFor="timezone"
            error={fe.timezone}
            className="sm:col-span-2"
          >
            <Select
              id="timezone"
              name="timezone"
              value={tz}
              onChange={(e) => setTz(e.target.value)}
            >
              {zoneOptions.map((z) => (
                <option key={z} value={z}>
                  {z}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <p className="bg-brand-50 text-brand-700 mt-4 rounded-lg px-3 py-2 text-sm">
          {describeSchedule({
            frequency,
            interval_count: interval,
            weekday,
            day_of_month: dom,
            time_of_day: time || "09:00",
            timezone: tz,
          })}
        </p>
      </fieldset>

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          name="is_active"
          defaultChecked={template?.is_active ?? true}
          className="accent-brand-600"
        />
        Active — create tickets on this schedule
      </label>

      <div className="border-line flex flex-wrap gap-3 border-t pt-6">
        <SubmitButton pendingText="Saving…">
          {template ? "Save schedule" : "Create scheduled task"}
        </SubmitButton>
        <LinkButton href={cancelHref} variant="secondary">
          Cancel
        </LinkButton>
      </div>
    </form>
  );
}
