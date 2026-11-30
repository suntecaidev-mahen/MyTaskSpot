"use client";

import { useActionState } from "react";
import { saveMyPreferences } from "@/actions/email";
import { initialActionState } from "@/actions/types";
import { Alert } from "@/components/ui/alert";
import { SubmitButton } from "@/components/ui/submit-button";
import type { UserRole } from "@/types/database";

const STAFF_OPTIONS: [string, string, UserRole[]][] = [
  ["ticket_created", "A new ticket is created (admins)", ["admin"]],
  ["assigned", "A ticket is assigned to me", ["admin", "agent"]],
  ["status_changed", "Status changes on my tickets", ["admin", "agent"]],
  ["resolved", "My tickets are resolved", ["admin", "agent"]],
  ["client_reply", "A client replies", ["admin", "agent"]],
  ["due_soon", "A ticket is due soon", ["admin", "agent"]],
  ["overdue", "A ticket becomes overdue", ["admin", "agent"]],
  ["escalated", "A ticket is escalated to my team", ["admin", "agent"]],
];

const REQUESTER_OPTIONS: [string, string][] = [
  ["acknowledgement", "Confirmation when I raise a ticket"],
  ["public_reply", "The team replies to me"],
  ["status_changed", "Status changes on my tickets"],
  ["resolved", "My ticket is resolved"],
];

export function PreferencesForm({
  role,
  prefs,
  isAvailable,
}: {
  role: UserRole;
  prefs: Record<string, boolean>;
  isAvailable: boolean;
}) {
  const [state, action] = useActionState(saveMyPreferences, initialActionState);
  const options: [string, string][] =
    role === "requester"
      ? REQUESTER_OPTIONS
      : STAFF_OPTIONS.filter(([, , roles]) => roles.includes(role)).map(
          ([k, l]) => [k, l],
        );

  return (
    <form action={action} className="space-y-4">
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.success && <Alert tone="success">{state.success}</Alert>}

      {role === "agent" && (
        <label className="border-line flex items-start gap-3 rounded-lg border p-3 text-sm">
          <input
            type="checkbox"
            name="is_available"
            defaultChecked={isAvailable}
            className="accent-brand-600 mt-0.5"
          />
          <span>
            <span className="text-ink font-medium">
              I&apos;m available for new tickets
            </span>
            <span className="text-muted block">
              Untick when you&apos;re away so round-robin skips you.
            </span>
          </span>
        </label>
      )}

      <fieldset className="space-y-2">
        <legend className="text-ink mb-1 text-sm font-medium">
          Email me when…
        </legend>
        {options.map(([key, label]) => (
          <label key={key} className="flex items-center gap-2 text-sm">
            <input type="hidden" name={`shown_${key}`} value="1" />
            <input
              type="checkbox"
              name={`notify_${key}`}
              defaultChecked={prefs[key] !== false}
              className="accent-brand-600"
            />
            {label}
          </label>
        ))}
      </fieldset>
      <SubmitButton pendingText="Saving…">Save preferences</SubmitButton>
    </form>
  );
}
