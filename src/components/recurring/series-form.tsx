"use client";

import { useActionState } from "react";
import { initialActionState, type ActionState } from "@/actions/types";
import { Alert } from "@/components/ui/alert";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { PRIORITIES, PRIORITY_LABELS } from "@/lib/labels";
import type { IssueSeriesRow } from "@/types/database";

type Props = {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  series?: Pick<
    IssueSeriesRow,
    "title" | "description" | "default_priority" | "is_active"
  >;
  submitLabel: string;
};

export function SeriesForm({ action, series, submitLabel }: Props) {
  const [state, formAction] = useActionState(action, initialActionState);
  const fe = state.fieldErrors ?? {};

  return (
    <form action={formAction} className="space-y-4" noValidate>
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.success && <Alert tone="success">{state.success}</Alert>}
      <Field
        label="Issue name"
        htmlFor="title"
        error={fe.title}
        hint="e.g. “Office printer jams on floor 2”"
      >
        <Input
          id="title"
          name="title"
          required
          maxLength={200}
          defaultValue={series?.title}
          aria-invalid={Boolean(fe.title)}
        />
      </Field>
      <Field
        label="Notes"
        htmlFor="description"
        error={fe.description}
        hint="Known cause, workaround, vendor ticket number…"
      >
        <Textarea
          id="description"
          name="description"
          rows={3}
          maxLength={5000}
          defaultValue={series?.description}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Default priority for new occurrences"
          htmlFor="default_priority"
        >
          <Select
            id="default_priority"
            name="default_priority"
            defaultValue={series?.default_priority ?? "P1"}
          >
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {p} · {PRIORITY_LABELS[p]}
              </option>
            ))}
          </Select>
        </Field>
        {series && (
          <label className="flex items-center gap-2 self-end pb-2.5 text-sm">
            <input
              type="checkbox"
              name="is_active"
              defaultChecked={series.is_active}
              className="accent-brand-600"
            />
            Active (shown in pickers and on the dashboard)
          </label>
        )}
      </div>
      <SubmitButton pendingText="Saving…">{submitLabel}</SubmitButton>
    </form>
  );
}
