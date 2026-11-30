"use client";

import { useActionState } from "react";
import { updateMyName } from "@/actions/profile";
import { initialActionState } from "@/actions/types";
import { Alert } from "@/components/ui/alert";
import { Field, Input } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";

export function NameForm({ defaultName }: { defaultName: string }) {
  const [state, action] = useActionState(updateMyName, initialActionState);

  return (
    <form action={action} className="space-y-4" noValidate>
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.success && <Alert tone="success">{state.success}</Alert>}
      <Field
        label="Full name"
        htmlFor="full_name"
        error={state.fieldErrors?.full_name}
      >
        <Input
          id="full_name"
          name="full_name"
          defaultValue={defaultName}
          autoComplete="name"
          maxLength={100}
          aria-invalid={Boolean(state.fieldErrors?.full_name)}
        />
      </Field>
      <SubmitButton pendingText="Saving…">Save name</SubmitButton>
    </form>
  );
}
