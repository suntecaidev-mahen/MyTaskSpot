"use client";

import { useActionState, useEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { addHoliday, deleteHoliday } from "@/actions/admin";
import { initialActionState } from "@/actions/types";
import { Alert } from "@/components/ui/alert";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import type { HolidayRow } from "@/types/database";

const fmt = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });

export function HolidaysCard({ holidays }: { holidays: HolidayRow[] }) {
  const [state, action] = useActionState(addHoliday, initialActionState);
  const ref = useRef<HTMLFormElement>(null);
  const router = useRouter();
  const [pending, start] = useTransition();
  const fe = state.fieldErrors ?? {};

  useEffect(() => {
    if (state.success) ref.current?.reset();
  }, [state]);

  return (
    <Card>
      <CardHeader
        title="Public holidays"
        description="These dates are skipped by the SLA clock (except 24×7 levels). Add each year's holidays."
      />
      <CardBody className="space-y-4">
        <form
          ref={ref}
          action={action}
          className="flex flex-wrap items-end gap-3"
          noValidate
        >
          <Field label="Date" htmlFor="holiday_date" error={fe.holiday_date}>
            <Input
              id="holiday_date"
              name="holiday_date"
              type="date"
              required
              className="w-44"
            />
          </Field>
          <Field
            label="Name"
            htmlFor="holiday_name"
            className="min-w-48 flex-1"
          >
            <Input
              id="holiday_name"
              name="name"
              maxLength={100}
              placeholder="e.g. Christmas Day"
            />
          </Field>
          <SubmitButton pendingText="Adding…">Add holiday</SubmitButton>
        </form>
        {state.error && <Alert tone="error">{state.error}</Alert>}

        {holidays.length === 0 ? (
          <p className="text-muted text-sm">No holidays added yet.</p>
        ) : (
          <ul className="divide-line divide-y text-sm">
            {holidays.map((h) => (
              <li
                key={h.holiday_date}
                className="flex items-center justify-between gap-3 py-2"
              >
                <span>
                  <span className="text-ink font-medium">
                    {fmt(h.holiday_date)}
                  </span>
                  {h.name && <span className="text-muted"> · {h.name}</span>}
                </span>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() =>
                    start(async () => {
                      await deleteHoliday(h.holiday_date);
                      router.refresh();
                    })
                  }
                  className="text-muted hover:text-danger-600 rounded p-1"
                  title="Remove"
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                  <span className="sr-only">Remove {h.holiday_date}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}
