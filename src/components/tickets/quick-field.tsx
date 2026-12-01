"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { quickUpdateTicket } from "@/actions/tickets";
import { Select } from "@/components/ui/form";

type Props = {
  ticketId: string;
  field: "status" | "priority" | "assignee_id";
  value: string;
  label: string;
  options: { value: string; label: string }[];
};

/** A select that saves immediately when changed (ticket detail sidebar). */
export function QuickField({ ticketId, field, value, label, options }: Props) {
  const router = useRouter();
  const [current, setCurrent] = useState(value);
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();

  // Keep in sync if the server value changes (e.g. after another edit)
  const [lastValue, setLastValue] = useState(value);
  if (value !== lastValue) {
    setLastValue(value);
    setCurrent(value);
  }

  function onChange(next: string) {
    const previous = current;
    setCurrent(next);
    setError(undefined);
    setSaved(false);
    startTransition(async () => {
      const fd = new FormData();
      fd.set("field", field);
      fd.set("value", next);
      const res = await quickUpdateTicket(ticketId, fd);
      if (res.error) {
        setCurrent(previous);
        setError(res.error);
      } else {
        setSaved(true);
        setTimeout(() => setSaved(false), 4000);
        router.refresh();
      }
    });
  }

  return (
    <div>
      <label
        htmlFor={`quick-${field}`}
        className="text-muted mb-1 block text-xs font-medium tracking-wide uppercase"
      >
        {label}
      </label>
      <Select
        id={`quick-${field}`}
        value={current}
        disabled={pending}
        onChange={(e) => onChange(e.target.value)}
        aria-describedby={error ? `quick-${field}-error` : undefined}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </Select>
      {error ? (
        <p id={`quick-${field}-error`} className="text-danger-600 mt-1 text-xs">
          {error}
        </p>
      ) : pending ? (
        <p className="text-muted mt-1 text-xs">Saving…</p>
      ) : saved ? (
        <p role="status" className="mt-1 text-xs font-medium text-green-700">
          ✓ Saved
        </p>
      ) : (
        <p className="text-muted mt-1 text-xs">Saves automatically when changed</p>
      )}
    </div>
  );
}
