"use client";

import { useEffect, useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Lock, X } from "lucide-react";
import { addComment } from "@/actions/comments";
import { quickUpdateTicket } from "@/actions/tickets";
import { initialActionState } from "@/actions/types";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/form";
import { cn } from "@/lib/utils";

/**
 * Close (or resolve) a ticket from the board. An optional message is posted
 * as a public reply first, so the customer's "resolved" email includes it.
 */
export function CloseTicketDialog({
  ticket,
  onClose,
}: {
  ticket: { id: string; ticket_key: string; title: string };
  onClose: () => void;
}) {
  const router = useRouter();
  const id = useId();
  const [status, setStatus] = useState<"closed" | "resolved">("closed");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const submit = () =>
    start(async () => {
      setError(undefined);
      if (note.trim()) {
        const fd = new FormData();
        fd.set("body", note.trim());
        fd.set("visibility", "public");
        const c = await addComment(ticket.id, initialActionState, fd);
        if (c.error || c.fieldErrors) {
          setError(c.error ?? c.fieldErrors?.body?.[0] ?? "Message not sent.");
          return;
        }
      }
      const fd = new FormData();
      fd.set("field", "status");
      fd.set("value", status);
      const res = await quickUpdateTicket(ticket.id, fd);
      if (res.error) {
        setError(res.error);
        return;
      }
      onClose();
      router.refresh();
    });

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={`${id}-t`}
    >
      <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="bg-surface relative w-full max-w-md overflow-hidden rounded-t-2xl shadow-2xl sm:rounded-2xl"
      >
        <div className="flex items-start justify-between gap-3 bg-gradient-to-r from-emerald-500 to-slate-600 px-5 py-4 text-white">
          <div className="min-w-0">
            <h2 id={`${id}-t`} className="text-lg font-bold">
              Move to Closed Bucket
            </h2>
            <p className="truncate text-sm text-white/85">
              {ticket.ticket_key} · {ticket.title}
            </p>
          </div>
          <button type="button" onClick={onClose} className="-mr-1 rounded-lg p-1.5 text-white/85 hover:bg-white/15 hover:text-white">
            <X className="size-5" aria-hidden="true" />
            <span className="sr-only">Cancel</span>
          </button>
        </div>

        <div className="space-y-4 px-5 py-5">
          <fieldset className="grid grid-cols-2 gap-2">
            <legend className="text-ink mb-1.5 text-sm font-medium">Mark the ticket as</legend>
            {(
              [
                ["closed", "Closed", "Finished. No further work.", Lock],
                ["resolved", "Resolved", "Fixed. The customer can reply to reopen it.", CheckCircle2],
              ] as const
            ).map(([v, label, hint, Icon]) => (
              <label
                key={v}
                className={cn(
                  "flex cursor-pointer flex-col gap-0.5 rounded-xl border-2 px-3 py-2 text-sm",
                  status === v ? "border-emerald-500 bg-emerald-50" : "border-line hover:border-emerald-200",
                )}
              >
                <input
                  type="radio"
                  name="status"
                  value={v}
                  checked={status === v}
                  onChange={() => setStatus(v)}
                  className="sr-only"
                />
                <span className="text-ink inline-flex items-center gap-1.5 font-bold">
                  <Icon className="size-4 text-emerald-600" aria-hidden="true" />
                  {label}
                </span>
                <span className="text-muted text-xs">{hint}</span>
              </label>
            ))}
          </fieldset>

          <div>
            <label htmlFor={`${id}-n`} className="text-ink mb-1.5 block text-sm font-medium">
              Message to the customer <span className="text-muted font-normal">(optional)</span>
            </label>
            <Textarea
              id={`${id}-n`}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={4}
              maxLength={20000}
              placeholder="e.g. We've reset your OTP settings. Please try again and reply if you still have trouble."
            />
            <p className="text-muted mt-1.5 text-xs">
              Sent to the customer with the &quot;resolved&quot; email (and shown in the live chat).
            </p>
          </div>

          {error && <Alert tone="error">{error}</Alert>}
        </div>

        <div className="border-line flex justify-end gap-2 border-t bg-slate-50/80 px-5 py-3">
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" disabled={pending} className="from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700">
            <CheckCircle2 className="size-4" aria-hidden="true" />
            {pending ? "Saving…" : status === "closed" ? "Close ticket" : "Mark resolved"}
          </Button>
        </div>
      </form>
    </div>
  );
}
