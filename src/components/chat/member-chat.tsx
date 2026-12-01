"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import {
  CheckCircle2,
  Headset,
  Loader2,
  LogOut,
  Paperclip,
  SendHorizontal,
  X,
} from "lucide-react";
import { LogoMark } from "@/components/layout/logo";
import { createClient } from "@/lib/supabase/client";
import {
  BOT_BYE,
  BOT_GLAD,
  BOT_GREETING,
  BOT_HANDOVER_NOT_HELPFUL,
  BOT_HANDOVER_OTHER,
  BOT_HELPFUL_QUESTION,
  BOT_NAME,
  BOT_TOPICS,
  type BotTopic,
} from "@/lib/chat/bot-flow";
import { cn } from "@/lib/utils";

const STORE = "mytaskspot-chat";
const BUCKET = "ticket-attachments";
const MAX_BYTES = 20 * 1024 * 1024;
const MAX_FILES = 5;
const ACCEPT =
  "image/png,image/jpeg,image/gif,image/webp,image/heic,video/mp4,video/webm,video/quicktime";

type Saved = { sessionId: string; token: string };
type Attachment = { id: string; name: string; type: string | null; url: string | null };
type Message = {
  id: string;
  from: "member" | "staff";
  name: string;
  body: string;
  created_at: string;
  attachments: Attachment[];
};
type ChatState = {
  ticket: { key: string; status: string; description: string; createdAt: string };
  memberName: string;
  ended: boolean;
};

function readSaved(): Saved | null {
  try {
    const raw = window.localStorage.getItem(STORE);
    const v = raw ? (JSON.parse(raw) as Saved) : null;
    return v?.sessionId && v?.token ? v : null;
  } catch {
    return null;
  }
}
function writeSaved(v: Saved | null) {
  try {
    if (v) window.localStorage.setItem(STORE, JSON.stringify(v));
    else window.localStorage.removeItem(STORE);
  } catch {
    /* private mode: the chat still works until the page is closed */
  }
}

function checkFiles(files: File[]): string | null {
  if (files.length > MAX_FILES) return `You can attach up to ${MAX_FILES} files at a time.`;
  for (const f of files) {
    if (!ACCEPT.split(",").includes(f.type))
      return `"${f.name}" isn't supported. Send screenshots (PNG, JPG) or videos (MP4, MOV, WEBM).`;
    if (f.size > MAX_BYTES) return `"${f.name}" is larger than 20 MB.`;
  }
  return null;
}

async function api<T>(url: string, token: string | null, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...(token ? { "x-chat-token": token } : {}),
      ...init?.headers,
    },
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    const err = new Error(data.error ?? "Something went wrong. Please try again.");
    (err as Error & { status?: number }).status = res.status;
    throw err;
  }
  return data;
}

/** Upload files straight to private storage, then post them as one message. */
async function sendMessage(saved: Saved, body: string, files: File[]) {
  let paths: string[] = [];
  if (files.length) {
    const { uploads } = await api<{ uploads: { path: string; token: string }[] }>(
      `/api/chat/${saved.sessionId}/uploads`,
      saved.token,
      {
        method: "POST",
        body: JSON.stringify({
          files: files.map((f) => ({ name: f.name, size: f.size, type: f.type })),
        }),
      },
    );
    const storage = createClient().storage.from(BUCKET);
    await Promise.all(
      uploads.map(async (u, i) => {
        const { error } = await storage.uploadToSignedUrl(u.path, u.token, files[i], {
          contentType: files[i].type,
        });
        if (error) throw new Error(`"${files[i].name}" could not be uploaded. Please try again.`);
      }),
    );
    paths = uploads.map((u) => u.path);
  }
  await api(`/api/chat/${saved.sessionId}/messages`, saved.token, {
    method: "POST",
    body: JSON.stringify({ body, paths }),
  });
}

export function MemberChat({ embed = false }: { embed?: boolean }) {
  const [saved, setSaved] = useState<Saved | null>(() => readSaved());
  const [notice, setNotice] = useState<string | null>(null);

  const leave = useCallback((message?: string) => {
    writeSaved(null);
    setSaved(null);
    setNotice(message ?? null);
  }, []);

  return (
    <div
      className={cn(
        "flex flex-col overflow-hidden bg-white",
        embed
          ? "h-dvh"
          : "h-[min(760px,calc(100dvh-2rem))] w-full max-w-md rounded-3xl shadow-2xl ring-1 shadow-indigo-500/20 ring-slate-200",
      )}
    >
      <header className="bg-hero relative overflow-hidden px-5 py-4 text-white">
        <div
          aria-hidden="true"
          className="absolute -top-10 -right-10 size-36 rounded-full bg-fuchsia-400/30 blur-2xl"
        />
        <div className="relative flex items-center gap-3">
          <span className="relative">
            <span className="flex size-11 items-center justify-center rounded-2xl bg-white shadow-md">
              <LogoMark className="size-8" />
            </span>
            <span className="absolute -right-0.5 -bottom-0.5 size-3 rounded-full bg-emerald-400 ring-2 ring-white" />
          </span>
          <div className="min-w-0">
            <h1 className="font-bold">{BOT_NAME}</h1>
            <p className="text-xs text-blue-100">
              Quick answers, or chat with our Customer Service team.
            </p>
          </div>
        </div>
      </header>

      {saved ? (
        <ChatView saved={saved} onLeave={leave} />
      ) : (
        <BotGuide
          notice={notice}
          onStarted={(s) => {
            writeSaved(s);
            setNotice(null);
            setSaved(s);
          }}
        />
      )}
    </div>
  );
}

/* ----------------------------------------------------------------------------
 * Step 0: self-help guide (bot). Wording lives in src/lib/chat/bot-flow.ts
 * ------------------------------------------------------------------------- */
type GuideEntry =
  | { kind: "bot"; lines: string[]; tips?: string[] }
  | { kind: "me"; text: string };
type GuidePhase = "menu" | "helpful" | "after" | "form" | "bye";

function BotGuide({
  notice,
  onStarted,
}: {
  notice: string | null;
  onStarted: (s: Saved) => void;
}) {
  const [log, setLog] = useState<GuideEntry[]>([{ kind: "bot", lines: BOT_GREETING }]);
  const [phase, setPhase] = useState<GuidePhase>("menu");
  const [topic, setTopic] = useState<BotTopic | null>(null);
  const [tipsTried, setTipsTried] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [log.length, phase]);

  const say = (...entries: GuideEntry[]) => setLog((l) => [...l, ...entries]);

  const choose = (t: BotTopic) => {
    setTopic(t);
    if (t.tips?.length) {
      say(
        { kind: "me", text: t.label },
        { kind: "bot", lines: [t.intro ?? ""], tips: t.tips },
        { kind: "bot", lines: [BOT_HELPFUL_QUESTION] },
      );
      setPhase("helpful");
    } else {
      say({ kind: "me", text: t.label }, { kind: "bot", lines: [BOT_HANDOVER_OTHER] });
      setTipsTried(false);
      setPhase("form");
    }
  };

  const options: [string, () => void][] =
    phase === "menu"
      ? BOT_TOPICS.map((t) => [t.label, () => choose(t)])
      : phase === "helpful"
        ? [
            ["Yes", () => {
              say({ kind: "me", text: "Yes" }, { kind: "bot", lines: [BOT_GLAD] });
              setPhase("after");
            }],
            ["No", () => {
              say({ kind: "me", text: "No" }, { kind: "bot", lines: [BOT_HANDOVER_NOT_HELPFUL] });
              setTipsTried(true);
              setPhase("form");
            }],
          ]
        : phase === "after"
          ? [
              ["Back to main menu", () => {
                say({ kind: "me", text: "Back to main menu" }, { kind: "bot", lines: [BOT_GREETING[1]] });
                setPhase("menu");
              }],
              ["Chat with Customer Service", () => {
                say({ kind: "me", text: "Chat with Customer Service" }, { kind: "bot", lines: [BOT_HANDOVER_OTHER] });
                setTipsTried(false);
                setPhase("form");
              }],
              ["No, that's all", () => {
                say({ kind: "me", text: "No, that's all" }, { kind: "bot", lines: [BOT_BYE] });
                setPhase("bye");
              }],
            ]
          : phase === "bye"
            ? [["Start again", () => {
                setLog([{ kind: "bot", lines: BOT_GREETING }]);
                setTopic(null);
                setPhase("menu");
              }]]
            : [];

  return (
    <div className="flex-1 space-y-3 overflow-y-auto bg-gradient-to-b from-slate-50 to-white px-4 py-4">
      {notice && (
        <p className="rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm text-amber-800 ring-1 ring-amber-200">
          {notice}
        </p>
      )}
      {log.map((e, i) =>
        e.kind === "me" ? (
          <div key={i} className="flex justify-end">
            <p className="from-brand-600 max-w-[85%] rounded-2xl rounded-br-md bg-gradient-to-br to-indigo-600 px-3.5 py-2 text-sm text-white shadow-sm">
              {e.text}
            </p>
          </div>
        ) : (
          <div key={i} className="flex items-end gap-2">
            <LogoMark className="mb-0.5 size-7" />
            <div className="max-w-[85%] space-y-1.5 rounded-2xl rounded-bl-md bg-white px-3.5 py-2.5 text-sm text-slate-800 shadow-sm ring-1 ring-slate-200">
              {e.lines.filter(Boolean).map((l) => (
                <p key={l}>{l}</p>
              ))}
              {e.tips && (
                <ul className="space-y-1.5 pt-0.5">
                  {e.tips.map((tip) => (
                    <li key={tip} className="flex gap-2">
                      <span aria-hidden="true">✅</span>
                      <span>{tip}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ),
      )}

      {options.length > 0 && (
        <div className="flex flex-wrap justify-end gap-2 pl-9" role="group" aria-label="Choose an option">
          {options.map(([label, act]) => (
            <button
              key={label}
              type="button"
              onClick={act}
              className="rounded-full border-2 border-blue-200 bg-white px-3.5 py-1.5 text-sm font-semibold text-blue-700 shadow-sm transition hover:border-blue-500 hover:bg-blue-50"
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {phase === "form" && (
        <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
          <StartForm
            compact
            notice={null}
            topic={topic?.label}
            tipsTried={tipsTried}
            onStarted={onStarted}
          />
        </div>
      )}
      <div ref={bottom} />
    </div>
  );
}

/* ----------------------------------------------------------------------------
 * Step 1: member details + issue
 * ------------------------------------------------------------------------- */
function StartForm({
  notice,
  onStarted,
  topic,
  tipsTried,
  compact = false,
}: {
  notice: string | null;
  onStarted: (s: Saved) => void;
  topic?: string;
  tipsTried?: boolean;
  compact?: boolean;
}) {
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const pick = (e: ChangeEvent<HTMLInputElement>) => {
    const next = [...files, ...Array.from(e.target.files ?? [])];
    e.target.value = "";
    const problem = checkFiles(next);
    setError(problem);
    if (!problem) setFiles(next);
  };

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      const started = await api<{ sessionId: string; token: string }>(
        "/api/chat/start",
        null,
        {
          method: "POST",
          body: JSON.stringify({
            name: fd.get("name"),
            card: fd.get("card"),
            email: fd.get("email"),
            description: fd.get("description"),
            topic,
            tipsTried,
            website: fd.get("website") || undefined,
          }),
        },
      );
      const s = { sessionId: started.sessionId, token: started.token };
      if (files.length) {
        try {
          await sendMessage(s, "", files);
        } catch {
          // the chat exists - files can be re-sent from the chat window
        }
      }
      onStarted(s);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Please try again.");
      setBusy(false);
    }
  };

  const field =
    "block w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-ink placeholder:text-slate-400 focus:border-brand-600 focus:bg-white focus:ring-2 focus:ring-brand-100 focus:outline-none";

  return (
    <form
      onSubmit={submit}
      className={compact ? "space-y-3.5" : "flex-1 space-y-3.5 overflow-y-auto px-5 py-5"}
    >
      {!compact && (
        <div className="rounded-2xl bg-gradient-to-br from-blue-50 to-violet-50 p-4 text-sm text-slate-700">
          <p className="font-semibold text-slate-900">Hi there 👋</p>
          <p className="mt-1">
            Tell us a little about yourself and the issue. A ticket is created
            straight away and our Customer Service team will reply right here.
          </p>
        </div>
      )}
      {topic && (
        <p className="inline-flex rounded-full bg-violet-50 px-3 py-1 text-xs font-semibold text-violet-700 ring-1 ring-violet-200">
          Topic: {topic}
        </p>
      )}

      {notice && (
        <p className="rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm text-amber-800 ring-1 ring-amber-200">
          {notice}
        </p>
      )}

      <label className="block">
        <span className="text-ink mb-1 block text-sm font-medium">Your name</span>
        <input name="name" required maxLength={100} autoComplete="name" className={field} />
      </label>
      <label className="block">
        <span className="text-ink mb-1 block text-sm font-medium">Loyalty card number</span>
        <input
          name="card"
          required
          maxLength={40}
          pattern="[A-Za-z0-9\- ]+"
          title="Letters, numbers and dashes"
          className={field}
        />
      </label>
      <label className="block">
        <span className="text-ink mb-1 block text-sm font-medium">Email address</span>
        <input name="email" type="email" required maxLength={254} autoComplete="email" className={field} />
      </label>
      <label className="block">
        <span className="text-ink mb-1 block text-sm font-medium">What&apos;s the issue?</span>
        <textarea
          name="description"
          required
          minLength={5}
          maxLength={5000}
          rows={4}
          placeholder="e.g. I can't receive the OTP when activating the app"
          data-gramm="false"
          data-lt-active="false"
          className={field}
        />
      </label>
      {/* honeypot */}
      <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />

      <div>
        <span className="text-ink mb-1 block text-sm font-medium">
          Screenshot or video <span className="text-muted font-normal">(optional, max 20 MB each)</span>
        </span>
        <FileChips files={files} onRemove={(i) => setFiles(files.filter((_, j) => j !== i))} />
        <label className="mt-1.5 inline-flex cursor-pointer items-center gap-2 rounded-xl border-2 border-dashed border-blue-200 px-3.5 py-2 text-sm font-medium text-blue-700 hover:bg-blue-50">
          <Paperclip className="size-4" aria-hidden="true" />
          Add files
          <input type="file" multiple accept={ACCEPT} onChange={pick} className="sr-only" />
        </label>
      </div>

      {error && (
        <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700 ring-1 ring-red-200">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={busy}
        className="from-brand-600 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r to-indigo-600 font-semibold text-white shadow-lg shadow-blue-600/25 hover:to-indigo-700 disabled:opacity-60"
      >
        {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Headset className="size-4" aria-hidden="true" />}
        {busy ? "Starting chat…" : "Start chat"}
      </button>
      <p className="text-center text-xs text-slate-500">
        Your details are used only to handle this request.
      </p>
    </form>
  );
}

/* ----------------------------------------------------------------------------
 * Step 2: the conversation
 * ------------------------------------------------------------------------- */
function ChatView({ saved, onLeave }: { saved: Saved; onLeave: (msg?: string) => void }) {
  const [state, setState] = useState<ChatState | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastAt = useRef<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);

  const poll = useCallback(async () => {
    try {
      const after = lastAt.current ? `?after=${encodeURIComponent(lastAt.current)}` : "";
      const data = await api<ChatState & { messages: Message[] }>(
        `/api/chat/${saved.sessionId}${after}`,
        saved.token,
      );
      setState({ ticket: data.ticket, memberName: data.memberName, ended: data.ended });
      if (data.messages.length) {
        lastAt.current = data.messages[data.messages.length - 1].created_at;
        setMessages((prev) => {
          const seen = new Set(prev.map((m) => m.id));
          return [...prev, ...data.messages.filter((m) => !seen.has(m.id))];
        });
      }
    } catch (err) {
      if ((err as { status?: number }).status === 404)
        onLeave("That chat has expired. You can start a new one below.");
    }
  }, [saved, onLeave]);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const loop = async () => {
      await poll();
      if (!alive) return;
      // fast while the window is visible, slower in the background
      timer = setTimeout(loop, document.visibilityState === "visible" ? 4000 : 15000);
    };
    void loop();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [poll]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, state?.ticket.key]);

  const pick = (e: ChangeEvent<HTMLInputElement>) => {
    const next = [...files, ...Array.from(e.target.files ?? [])];
    e.target.value = "";
    const problem = checkFiles(next);
    setError(problem);
    if (!problem) setFiles(next);
  };

  const send = async () => {
    if (sending || (!text.trim() && files.length === 0)) return;
    setSending(true);
    setError(null);
    try {
      await sendMessage(saved, text.trim(), files);
      setText("");
      setFiles([]);
      await poll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Message not sent.");
    } finally {
      setSending(false);
    }
  };

  const end = async () => {
    if (!window.confirm("End this chat? Your ticket stays open and we'll reply by email.")) return;
    try {
      await api(`/api/chat/${saved.sessionId}/end`, saved.token, { method: "POST" });
    } catch {
      /* ignore */
    }
    onLeave("Chat ended. We'll email you with any updates on your ticket.");
  };

  if (!state)
    return (
      <div className="flex flex-1 items-center justify-center text-slate-400">
        <Loader2 className="size-6 animate-spin" aria-label="Loading chat" />
      </div>
    );

  const issue = state.ticket.description.split("\n\n").slice(1).join("\n\n").trim();
  const first = state.memberName.split(/\s+/)[0];
  const closed = state.ticket.status === "closed" || state.ended;

  return (
    <>
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-4 py-2 text-xs">
        <span className="text-slate-600">
          Ticket <strong className="font-mono text-slate-900">{state.ticket.key}</strong>
        </span>
        <button type="button" onClick={end} className="inline-flex items-center gap-1 font-medium text-slate-500 hover:text-red-600">
          <LogOut className="size-3.5" aria-hidden="true" /> End chat
        </button>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto bg-gradient-to-b from-slate-50 to-white px-4 py-4" aria-live="polite">
        <SystemBubble>
          Hi {first}! We&apos;ve created ticket <strong>{state.ticket.key}</strong> for you.
          A Customer Service team member will reply here shortly. We&apos;ll also email you
          if you leave the chat.
        </SystemBubble>
        {issue && (
          <Bubble mine name="You" at={state.ticket.createdAt}>
            {issue}
          </Bubble>
        )}
        {messages.map((m) => (
          <Bubble key={m.id} mine={m.from === "member"} name={m.name} at={m.created_at} files={m.attachments}>
            {m.body.startsWith("📎 Sent") && m.attachments.length ? null : m.body}
          </Bubble>
        ))}
        {state.ticket.status === "resolved" && (
          <SystemBubble tone="good">
            <CheckCircle2 className="mr-1 inline size-4" aria-hidden="true" />
            We&apos;ve marked this as resolved. Still having trouble? Just reply and we&apos;ll reopen it.
          </SystemBubble>
        )}
        <div ref={bottom} />
      </div>

      {closed ? (
        <div className="border-t border-slate-100 p-4 text-center text-sm text-slate-600">
          This chat is closed.{" "}
          <button type="button" onClick={() => onLeave()} className="text-brand-600 font-semibold hover:underline">
            Start a new chat
          </button>
        </div>
      ) : (
        <div className="border-t border-slate-100 bg-white p-3">
          {files.length > 0 && (
            <div className="mb-2">
              <FileChips files={files} onRemove={(i) => setFiles(files.filter((_, j) => j !== i))} />
            </div>
          )}
          {error && <p role="alert" className="mb-2 text-xs text-red-600">{error}</p>}
          <div className="flex items-end gap-2">
            <label className="flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-blue-700" title="Attach screenshot or video">
              <Paperclip className="size-5" aria-hidden="true" />
              <span className="sr-only">Attach screenshot or video</span>
              <input type="file" multiple accept={ACCEPT} onChange={pick} className="sr-only" />
            </label>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send();
                }
              }}
              rows={1}
              maxLength={4000}
              placeholder="Type your message…"
              data-gramm="false"
              data-lt-active="false"
              aria-label="Message"
              className="max-h-32 min-h-10 flex-1 resize-none rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-brand-600 focus:bg-white focus:ring-2 focus:ring-brand-100 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => void send()}
              disabled={sending || (!text.trim() && files.length === 0)}
              className="from-brand-600 flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br to-indigo-600 text-white shadow-md disabled:opacity-40"
            >
              {sending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <SendHorizontal className="size-4" aria-hidden="true" />}
              <span className="sr-only">Send</span>
            </button>
          </div>
        </div>
      )}
    </>
  );
}

function SystemBubble({ children, tone = "info" }: { children: React.ReactNode; tone?: "info" | "good" }) {
  return (
    <p
      className={cn(
        "mx-auto max-w-[90%] rounded-2xl px-4 py-2.5 text-center text-xs",
        tone === "good" ? "bg-emerald-50 text-emerald-800" : "bg-blue-50 text-blue-900",
      )}
    >
      {children}
    </p>
  );
}

const timeFmt = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });

function Bubble({
  mine,
  name,
  at,
  files = [],
  children,
}: {
  mine: boolean;
  name: string;
  at: string;
  files?: Attachment[];
  children: React.ReactNode;
}) {
  return (
    <div className={cn("flex flex-col", mine ? "items-end" : "items-start")}>
      <span className="mb-1 px-1 text-[11px] text-slate-500">
        {name} · {timeFmt.format(new Date(at))}
      </span>
      <div
        className={cn(
          "max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm whitespace-pre-wrap shadow-sm",
          mine
            ? "from-brand-600 rounded-br-md bg-gradient-to-br to-indigo-600 text-white"
            : "rounded-bl-md bg-white text-slate-900 ring-1 ring-slate-200",
          !children && files.length > 0 && "bg-none p-1.5",
        )}
      >
        {children}
        {files.length > 0 && (
          <div className={cn("grid gap-1.5", children ? "mt-2" : "")}>
            {files.map((f) =>
              !f.url ? null : f.type?.startsWith("video/") ? (
                <video key={f.id} src={f.url} controls preload="metadata" className="max-h-60 w-full rounded-xl bg-black" />
              ) : (
                <a key={f.id} href={f.url} target="_blank" rel="noopener noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL from private storage */}
                  <img src={f.url} alt={f.name} className="max-h-60 rounded-xl object-cover" />
                </a>
              ),
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function FileChips({ files, onRemove }: { files: File[]; onRemove: (i: number) => void }) {
  if (!files.length) return null;
  return (
    <ul className="flex flex-wrap gap-1.5">
      {files.map((f, i) => (
        <li key={`${f.name}-${i}`} className="inline-flex max-w-full items-center gap-1 rounded-full bg-blue-50 py-1 pr-1 pl-3 text-xs text-blue-800 ring-1 ring-blue-200">
          <span className="truncate">{f.name}</span>
          <span className="text-blue-500">({(f.size / 1024 / 1024).toFixed(1)} MB)</span>
          <button type="button" onClick={() => onRemove(i)} className="rounded-full p-0.5 hover:bg-blue-100">
            <X className="size-3.5" aria-hidden="true" />
            <span className="sr-only">Remove {f.name}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
