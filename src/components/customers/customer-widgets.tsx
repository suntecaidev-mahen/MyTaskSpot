"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { Ban, Plus, Trash2, X } from "lucide-react";
import {
  addCustomerNote,
  deleteCustomerNote,
  setCustomerBlocked,
  setCustomerTags,
} from "@/actions/customers";
import { initialActionState } from "@/actions/types";
import { cn } from "@/lib/utils";

/** Chips + "add tag" box; saves immediately. */
export function TagEditor({ id, tags, suggestions }: { id: string; tags: string[]; suggestions: string[] }) {
  const [list, setList] = useState(tags);
  const [text, setText] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const save = (next: string[]) => {
    const before = list;
    setList(next);
    setMsg(null);
    start(async () => {
      const r = await setCustomerTags(id, next);
      if (r.error) {
        setList(before);
        setMsg(r.error);
      }
    });
  };
  const add = (t: string) => {
    const v = t.trim().slice(0, 30);
    if (!v || list.some((x) => x.toLowerCase() === v.toLowerCase())) return setText("");
    save([...list, v]);
    setText("");
  };
  const unused = suggestions.filter((s) => !list.some((x) => x.toLowerCase() === s.toLowerCase())).slice(0, 8);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-1.5">
        {list.length === 0 && <span className="text-muted text-sm">No tags yet.</span>}
        {list.map((t) => (
          <span key={t} className="inline-flex items-center gap-1 rounded-full bg-violet-50 py-1 pr-1 pl-3 text-sm font-medium text-violet-700 ring-1 ring-violet-200">
            {t}
            <button type="button" disabled={pending} onClick={() => save(list.filter((x) => x !== t))} className="rounded-full p-0.5 hover:bg-violet-100">
              <X className="size-3.5" aria-hidden="true" />
              <span className="sr-only">Remove tag {t}</span>
            </button>
          </span>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          add(text);
        }}
        className="mt-3 flex gap-2"
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={30}
          placeholder="Add a tag, e.g. VIP"
          aria-label="New tag"
          className="border-line h-9 flex-1 rounded-xl border px-3 text-sm focus:outline-2 focus:outline-blue-500"
        />
        <button type="submit" disabled={pending || !text.trim()} className="inline-flex h-9 items-center gap-1 rounded-xl bg-violet-600 px-3 text-sm font-semibold text-white disabled:opacity-50">
          <Plus className="size-4" aria-hidden="true" /> Add
        </button>
      </form>
      {unused.length > 0 && (
        <p className="mt-2 flex flex-wrap items-center gap-1 text-xs">
          <span className="text-muted">Quick add:</span>
          {unused.map((s) => (
            <button key={s} type="button" onClick={() => add(s)} className="rounded-full px-2 py-0.5 text-violet-700 ring-1 ring-violet-200 hover:bg-violet-50">
              {s}
            </button>
          ))}
        </p>
      )}
      {msg && <p className="mt-2 text-xs text-red-600">{msg}</p>}
    </div>
  );
}

export function NoteForm({ id }: { id: string }) {
  const [state, action, pending] = useActionState(addCustomerNote.bind(null, id), initialActionState);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.success) ref.current?.reset();
  }, [state]);
  return (
    <form ref={ref} action={action} className="space-y-2">
      <textarea
        name="body"
        rows={3}
        maxLength={5000}
        required
        placeholder="e.g. Prefers WhatsApp. Called about carpark dollars on 1 Dec."
        aria-label="New note"
        className="border-line w-full rounded-xl border px-3 py-2 text-sm focus:outline-2 focus:outline-blue-500"
      />
      {(state.error || state.fieldErrors?.body) && (
        <p className="text-xs text-red-600">{state.error ?? state.fieldErrors?.body?.[0]}</p>
      )}
      <button type="submit" disabled={pending} className="from-brand-600 h-9 rounded-xl bg-gradient-to-r to-indigo-600 px-4 text-sm font-semibold text-white shadow-sm disabled:opacity-60">
        {pending ? "Saving…" : "Add note"}
      </button>
    </form>
  );
}

export function DeleteNoteButton({ customerId, noteId }: { customerId: string; noteId: string }) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-1">
      <button
        type="button"
        disabled={pending}
        title="Delete note"
        onClick={() => {
          if (!window.confirm("Delete this note?")) return;
          start(async () => {
            const r = await deleteCustomerNote(customerId, noteId);
            if (r.error) setErr(r.error);
          });
        }}
        className="text-muted rounded-lg p-1 hover:bg-red-50 hover:text-red-600"
      >
        <Trash2 className="size-3.5" aria-hidden="true" />
        <span className="sr-only">Delete note</span>
      </button>
      {err && <span className="text-xs text-red-600">{err}</span>}
    </span>
  );
}

export function BlockToggle({ id, blocked }: { id: string; blocked: boolean }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        if (!window.confirm(blocked ? "Unblock this customer?" : "Block this customer? Their emails and live chats will be refused.")) return;
        start(async () => {
          await setCustomerBlocked(id, !blocked);
        });
      }}
      className={cn(
        "inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold ring-1",
        blocked ? "text-ink bg-white ring-slate-200 hover:bg-slate-50" : "bg-white text-red-600 ring-red-200 hover:bg-red-50",
      )}
    >
      <Ban className="size-4" aria-hidden="true" />
      {blocked ? "Unblock" : "Block"}
    </button>
  );
}
