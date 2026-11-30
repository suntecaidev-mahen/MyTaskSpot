"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Send } from "lucide-react";
import {
  cancelEmail,
  retryEmail,
  sendPendingNow,
  setContactBlocked,
} from "@/actions/email";
import type { ActionState } from "@/actions/types";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

function useRunner() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>();
  const run = (fn: () => Promise<ActionState>) =>
    start(async () => {
      const r = await fn();
      setMsg(
        r.error
          ? { ok: false, text: r.error }
          : r.success
            ? { ok: true, text: r.success }
            : undefined,
      );
      router.refresh();
    });
  return { pending, msg, run };
}

export function SendNowButton() {
  const { pending, msg, run } = useRunner();
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button onClick={() => run(sendPendingNow)} disabled={pending}>
        <Send className="size-4" aria-hidden="true" />
        {pending ? "Sending…" : "Send pending emails now"}
      </Button>
      {msg && (
        <span
          className={cn(
            "text-sm",
            msg.ok ? "text-green-700" : "text-danger-600",
          )}
        >
          {msg.text}
        </span>
      )}
    </div>
  );
}

export function OutboxRowActions({
  id,
  status,
}: {
  id: string;
  status: string;
}) {
  const { pending, msg, run } = useRunner();
  return (
    <span className="flex flex-col items-start gap-1">
      <span className="flex gap-3">
        {(status === "failed" || status === "cancelled") && (
          <button
            type="button"
            disabled={pending}
            onClick={() => run(() => retryEmail(id))}
            className="text-brand-600 hover:text-brand-700 text-xs font-medium"
          >
            Retry
          </button>
        )}
        {status === "pending" && (
          <button
            type="button"
            disabled={pending}
            onClick={() => run(() => cancelEmail(id))}
            className="text-muted hover:text-danger-600 text-xs font-medium"
          >
            Cancel
          </button>
        )}
      </span>
      {msg && !msg.ok && (
        <span className="text-danger-600 text-xs">{msg.text}</span>
      )}
    </span>
  );
}

export function BlockSenderButton({
  email,
  blocked,
}: {
  email: string;
  blocked: boolean;
}) {
  const { pending, run } = useRunner();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        if (
          blocked ||
          window.confirm(
            `Block ${email}? Future emails from this address will be ignored.`,
          )
        )
          run(() => setContactBlocked(email, !blocked));
      }}
      className="text-muted hover:text-danger-600 text-xs font-medium"
    >
      {blocked ? "Unblock" : "Block sender"}
    </button>
  );
}
