"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Lock, MessageSquare } from "lucide-react";
import { addComment } from "@/actions/comments";
import { initialActionState } from "@/actions/types";
import { Alert } from "@/components/ui/alert";
import { Textarea } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { cn } from "@/lib/utils";

type Props = {
  ticketId: string;
  isStaff: boolean;
  /** Who receives public replies by email (shown as a hint to staff). */
  clientLabel: string | null;
};

export function CommentForm({ ticketId, isStaff, clientLabel }: Props) {
  const [state, action] = useActionState(
    addComment.bind(null, ticketId),
    initialActionState,
  );
  const [visibility, setVisibility] = useState<"public" | "internal">("public");
  const formRef = useRef<HTMLFormElement>(null);

  // Clear the textarea after a successful post.
  useEffect(() => {
    if (state.success) formRef.current?.reset();
  }, [state]);

  const internal = visibility === "internal";

  return (
    <form ref={formRef} action={action} className="space-y-3" noValidate>
      {state.error && <Alert tone="error">{state.error}</Alert>}

      {isStaff && (
        <div
          role="radiogroup"
          aria-label="Comment type"
          className="border-line bg-page inline-flex rounded-lg border p-1 text-sm"
        >
          {(
            [
              ["public", "Reply", MessageSquare],
              ["internal", "Internal note", Lock],
            ] as const
          ).map(([value, label, Icon]) => (
            <label
              key={value}
              className={cn(
                "flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors",
                visibility === value
                  ? "bg-surface text-ink shadow-sm"
                  : "text-muted hover:text-ink",
              )}
            >
              <input
                type="radio"
                name="visibility"
                value={value}
                checked={visibility === value}
                onChange={() => setVisibility(value)}
                className="sr-only"
              />
              <Icon className="size-4" aria-hidden="true" />
              {label}
            </label>
          ))}
        </div>
      )}

      <Textarea
        name="body"
        rows={4}
        required
        maxLength={20000}
        aria-label={internal ? "Internal note" : "Reply"}
        placeholder={internal ? "Visible to staff only…" : "Write a reply…"}
        aria-invalid={Boolean(state.fieldErrors?.body)}
        className={cn(internal && "border-warning-100 bg-warning-50/60")}
      />
      {state.fieldErrors?.body && (
        <p className="text-danger-600 text-sm">{state.fieldErrors.body[0]}</p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted text-xs">
          {isStaff
            ? internal
              ? "Only Admins and Customer Service can see internal notes."
              : clientLabel
                ? `${clientLabel} will be emailed this reply.`
                : "Visible to the requester."
            : "Our team will be notified."}
        </p>
        <SubmitButton
          pendingText="Posting…"
          variant={internal ? "secondary" : "primary"}
        >
          {internal ? "Add note" : "Post reply"}
        </SubmitButton>
      </div>
    </form>
  );
}
