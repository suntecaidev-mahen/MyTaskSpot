"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Headset, Lock, LogOut, SendHorizontal } from "lucide-react";
import { addComment } from "@/actions/comments";
import { claimChat, endChat, markChatRead } from "@/actions/chats";
import { quickUpdateTicket } from "@/actions/tickets";
import { initialActionState } from "@/actions/types";
import { cn } from "@/lib/utils";

/** Re-fetches the page every few seconds while it's visible (new chat messages). */
export function LiveRefresh({ seconds = 5 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, seconds * 1000);
    return () => clearInterval(id);
  }, [router, seconds]);
  return null;
}

/** Marks the open chat as read whenever a newer member message arrives. */
export function MarkChatRead({ sessionId, latest }: { sessionId: string; latest: string }) {
  useEffect(() => {
    void markChatRead(sessionId);
  }, [sessionId, latest]);
  return null;
}

/** Compact "Owner" picker for the chat header: hand the chat to another CS agent. */
export function ChatAssignSelect({
  ticketId,
  value,
  currentName,
  staff,
}: {
  ticketId: string;
  value: string;
  currentName: string | null;
  staff: { id: string; name: string; level: string; away: boolean }[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [current, setCurrent] = useState(value);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [last, setLast] = useState(value);
  if (value !== last) {
    setLast(value);
    setCurrent(value);
  }

  const known = staff.some((s) => s.id === value);
  const teams = [...new Set(staff.map((s) => s.level))].sort();

  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <label htmlFor={`assign-${ticketId}`} className="text-muted">
        Owner:
      </label>
      <select
        id={`assign-${ticketId}`}
        value={current}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.value;
          const before = current;
          setCurrent(next);
          setMsg(null);
          start(async () => {
            const fd = new FormData();
            fd.set("field", "assignee_id");
            fd.set("value", next);
            const res = await quickUpdateTicket(ticketId, fd);
            if (res.error) {
              setCurrent(before);
              setMsg({ ok: false, text: res.error });
            } else {
              const who = staff.find((s) => s.id === next)?.name;
              setMsg({ ok: true, text: who ? `Assigned to ${who}` : "Unassigned" });
              router.refresh();
            }
          });
        }}
        className="text-ink focus:border-brand-600 focus:ring-brand-100 h-7 max-w-48 rounded-lg border border-slate-200 bg-white pr-7 pl-2 text-xs font-semibold focus:ring-2 focus:outline-none disabled:opacity-60"
      >
        <option value="">Unassigned (waiting)</option>
        {!known && value && <option value={value}>{currentName ?? "Former user"}</option>}
        {teams.map((t) => (
          <optgroup key={t} label={`${t} team`}>
            {staff
              .filter((s) => s.level === t)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {s.away ? " (away)" : ""}
                </option>
              ))}
          </optgroup>
        ))}
      </select>
      {pending && <span className="text-muted">Saving…</span>}
      {msg && (
        <span className={msg.ok ? "font-medium text-green-700" : "font-medium text-red-600"}>
          {msg.text}
        </span>
      )}
    </span>
  );
}

/** Take a waiting (unassigned) chat. First one wins. */
export function PickUpButton({ ticketId }: { ticketId: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await claimChat(ticketId);
            if (!res.ok)
              setMsg(res.by ? `${res.by} already picked up this chat.` : (res.error ?? "Please try again."));
            router.refresh();
          })
        }
        className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-gradient-to-r from-orange-500 to-rose-500 px-3 text-sm font-bold text-white shadow-md hover:from-orange-600 hover:to-rose-600 disabled:opacity-60"
      >
        <Headset className="size-4" aria-hidden="true" />
        {pending ? "Picking up…" : "Pick up"}
      </button>
      {msg && <span className="text-xs font-medium text-red-600">{msg}</span>}
    </span>
  );
}

export function EndChatButton({ sessionId }: { sessionId: string }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        if (window.confirm("End this chat? The member can't send more messages here, but the ticket stays as it is."))
          start(async () => {
            await endChat(sessionId);
          });
      }}
      className="text-muted inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
    >
      <LogOut className="size-4" aria-hidden="true" />
      End chat
    </button>
  );
}

/** Compact reply box: Enter sends, Shift+Enter = new line. */
export function ChatReplyBox({ ticketId, disabled }: { ticketId: string; disabled?: boolean }) {
  const router = useRouter();
  const [state, action, pending] = useActionState(addComment.bind(null, ticketId), initialActionState);
  const [internal, setInternal] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.success) {
      formRef.current?.reset();
      router.refresh();
    }
  }, [state, router]);

  return (
    <form ref={formRef} action={action} className="space-y-2">
      {state.error && <p role="alert" className="text-sm text-red-600">{state.error}</p>}
      {state.fieldErrors?.body && <p role="alert" className="text-sm text-red-600">{state.fieldErrors.body[0]}</p>}
      <input type="hidden" name="visibility" value={internal ? "internal" : "public"} />
      <div className="flex items-end gap-2">
        <textarea
          name="body"
          rows={2}
          maxLength={20000}
          required
          disabled={disabled}
          placeholder={
            disabled
              ? "This chat has ended. Reply from the ticket page to email the member."
              : internal
                ? "Internal note (staff only)…"
                : "Type a reply… (Enter to send)"
          }
          aria-label={internal ? "Internal note" : "Reply"}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              formRef.current?.requestSubmit();
            }
          }}
          className={cn(
            "max-h-40 min-h-12 flex-1 resize-y rounded-xl border px-3.5 py-2.5 text-sm focus:ring-2 focus:outline-none disabled:bg-slate-50",
            internal
              ? "border-amber-200 bg-amber-50/60 focus:ring-amber-100"
              : "border-line focus:border-brand-600 focus:ring-brand-100 bg-white",
          )}
        />
        <button
          type="submit"
          disabled={pending || disabled}
          className={cn(
            "flex size-12 shrink-0 items-center justify-center rounded-xl text-white shadow-md disabled:opacity-40",
            internal
              ? "bg-amber-500 hover:bg-amber-600"
              : "from-brand-600 bg-gradient-to-br to-indigo-600",
          )}
        >
          <SendHorizontal className="size-5" aria-hidden="true" />
          <span className="sr-only">Send</span>
        </button>
      </div>
      <label className="text-muted inline-flex cursor-pointer items-center gap-1.5 text-xs">
        <input
          type="checkbox"
          checked={internal}
          onChange={(e) => setInternal(e.target.checked)}
          className="accent-amber-500"
        />
        <Lock className="size-3.5" aria-hidden="true" />
        Internal note (the member won&apos;t see it)
      </label>
    </form>
  );
}
