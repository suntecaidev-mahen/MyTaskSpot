"use client";

import { useActionState } from "react";
import { setPassword } from "@/actions/auth";
import { initialActionState } from "@/actions/types";
import { Alert } from "@/components/ui/alert";
import { Field, Input } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";

/**
 * mode="set": after an invite / reset link, then redirects to `next`.
 * mode="change": on the profile page, stays put and shows a success message.
 */
export function SetPasswordForm({
  next = "/dashboard",
  mode = "set",
}: {
  next?: string;
  mode?: "set" | "change";
}) {
  const [state, action] = useActionState(setPassword, initialActionState);

  return (
    <form action={action} className="mt-6 space-y-4" noValidate>
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.success && <Alert tone="success">{state.success}</Alert>}
      <input type="hidden" name="next" value={next} />
      <input type="hidden" name="mode" value={mode} />
      <Field
        label="New password"
        htmlFor="password"
        error={state.fieldErrors?.password}
        hint="At least 8 characters."
      >
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          aria-invalid={Boolean(state.fieldErrors?.password)}
        />
      </Field>
      <Field
        label="Confirm password"
        htmlFor="confirm"
        error={state.fieldErrors?.confirm}
      >
        <Input
          id="confirm"
          name="confirm"
          type="password"
          autoComplete="new-password"
          required
          aria-invalid={Boolean(state.fieldErrors?.confirm)}
        />
      </Field>
      <SubmitButton
        className={mode === "set" ? "w-full" : undefined}
        pendingText="Saving…"
      >
        {mode === "set" ? "Save password and continue" : "Update password"}
      </SubmitButton>
    </form>
  );
}
