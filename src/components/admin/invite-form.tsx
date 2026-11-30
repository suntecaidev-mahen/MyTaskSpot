"use client";

import { useActionState, useEffect, useRef } from "react";
import { inviteUser } from "@/actions/admin";
import { initialActionState } from "@/actions/types";
import { Alert } from "@/components/ui/alert";
import { Field, Input, Select } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";

export function InviteForm() {
  const [state, action] = useActionState(inviteUser, initialActionState);
  const ref = useRef<HTMLFormElement>(null);
  const fe = state.fieldErrors ?? {};

  useEffect(() => {
    if (state.success) ref.current?.reset();
  }, [state]);

  return (
    <form ref={ref} action={action} className="space-y-4" noValidate>
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.success && <Alert tone="success">{state.success}</Alert>}
      <div className="grid gap-4 md:grid-cols-[1fr_1fr_12rem_auto] md:items-start">
        <Field label="Full name" htmlFor="invite-name" error={fe.full_name}>
          <Input
            id="invite-name"
            name="full_name"
            required
            maxLength={100}
            aria-invalid={Boolean(fe.full_name)}
          />
        </Field>
        <Field label="Email" htmlFor="invite-email" error={fe.email}>
          <Input
            id="invite-email"
            name="email"
            type="email"
            required
            autoComplete="off"
            aria-invalid={Boolean(fe.email)}
          />
        </Field>
        <Field label="Role" htmlFor="invite-role" error={fe.role}>
          <Select id="invite-role" name="role" defaultValue="requester">
            <option value="requester">Requester</option>
            <option value="agent">Customer Service</option>
            <option value="admin">Admin</option>
          </Select>
        </Field>
        <div className="md:pt-[1.625rem]">
          <SubmitButton pendingText="Sending…" className="w-full md:w-auto">
            Send invite
          </SubmitButton>
        </div>
      </div>
      <p className="text-muted text-xs">
        <strong className="text-ink font-medium">Requester</strong> raises
        tickets and sees only their own ·{" "}
        <strong className="text-ink font-medium">Customer Service</strong> works
        on all tickets and joins round-robin ·{" "}
        <strong className="text-ink font-medium">Admin</strong> everything, plus
        users and settings.
      </p>
    </form>
  );
}
