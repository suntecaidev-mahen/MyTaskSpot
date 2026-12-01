"use client";

import { useActionState } from "react";
import type { ActionState } from "@/actions/types";
import { initialActionState } from "@/actions/types";
import { Alert } from "@/components/ui/alert";
import { Field, Input } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import type { ContactRow } from "@/types/database";

type Props = {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  customer?: Pick<ContactRow, "name" | "email" | "phone" | "loyalty_card" | "company">;
  /** show the tags box (new customers only - existing ones use the tag editor) */
  withTags?: boolean;
  submitLabel: string;
};

export function CustomerForm({ action, customer, withTags, submitLabel }: Props) {
  const [state, formAction] = useActionState(action, initialActionState);
  const err = (k: string) => state.fieldErrors?.[k];

  return (
    <form action={formAction} className="space-y-4" noValidate>
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.success && <Alert tone="success">{state.success}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" htmlFor="c-name" error={err("name")}>
          <Input id="c-name" name="name" defaultValue={customer?.name ?? ""} maxLength={200} required />
        </Field>
        <Field label="Email" htmlFor="c-email" error={err("email")}>
          <Input id="c-email" name="email" type="email" defaultValue={customer?.email ?? ""} maxLength={254} required />
        </Field>
        <Field label="Phone" htmlFor="c-phone" error={err("phone")}>
          <Input id="c-phone" name="phone" type="tel" defaultValue={customer?.phone ?? ""} maxLength={40} />
        </Field>
        <Field label="Loyalty card number" htmlFor="c-card" error={err("loyalty_card")}>
          <Input id="c-card" name="loyalty_card" defaultValue={customer?.loyalty_card ?? ""} maxLength={40} />
        </Field>
        <Field label="Company" htmlFor="c-company" error={err("company")} className="sm:col-span-2">
          <Input id="c-company" name="company" defaultValue={customer?.company ?? ""} maxLength={120} />
        </Field>
        {withTags && (
          <Field label="Tags" htmlFor="c-tags" hint="Separate with commas, e.g. VIP, Carpark user" className="sm:col-span-2">
            <Input id="c-tags" name="tags" maxLength={600} placeholder="VIP, Carpark user" />
          </Field>
        )}
      </div>
      <SubmitButton pendingText="Saving…">{submitLabel}</SubmitButton>
    </form>
  );
}
