"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BellRing, Hand, Headset, Loader2, MessageCircle, Ticket, X } from "lucide-react";
import { claimChat } from "@/actions/chats";
import { createClient } from "@/lib/supabase/client";
import { PriorityBadge } from "@/components/tickets/badges";
import { cn } from "@/lib/utils";
import type { NotificationRow } from "@/types/database";

const MAX_SHOWN = 3;
const POLL_MS = 20_000;
/** How long "X already picked up this chat" stays before closing by itself */
const TAKEN_CLOSE_MS = 8_000;

type Item = NotificationRow & { busy?: boolean; error?: string };

/** Short two-tone chime (ignored if the browser blocks sound). */
function chime() {
  try {
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    [880, 1320].forEach((freq, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.15);
      g.gain.exponentialRampToValueAtTime(0.15, ctx.currentTime + i * 0.15 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.15 + 0.3);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + i * 0.15);
      o.stop(ctx.currentTime + i * 0.15 + 0.32);
    });
    setTimeout(() => void ctx.close(), 800);
  } catch {
    /* no sound */
  }
}

function ago(iso: string) {
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h} h ago` : `${Math.round(h / 24)} d ago`;
}

/**
 * Corner pop-ups:
 *  - "Ticket / chat assigned to you"
 *  - "New live chat waiting" with a Pick up button (sent to every available
 *    CS agent; the first to pick it up gets it, the others see who took it)
 * Live via Supabase Realtime, with a 20-second check as a fallback.
 */
export function NotificationPopups({ userId }: { userId: string }) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [items, setItems] = useState<Item[]>([]);
  const shown = useRef(new Set<string>());
  const first = useRef(true);

  const markRead = useCallback(
    (ids: string[]) => {
      if (!ids.length) return;
      setItems((prev) => prev.filter((i) => !ids.includes(i.id)));
      void supabase
        .from("notifications")
        .update({ read_at: new Date().toISOString() })
        .in("id", ids);
    },
    [supabase],
  );

  const takenElsewhere = useCallback(
    (n: NotificationRow) =>
      n.kind === "chat_waiting" && Boolean(n.data.claimed_by) && n.data.claimed_by_id !== userId,
    [userId],
  );

  /** New rows and updates (e.g. someone picked up a waiting chat). */
  const receive = useCallback(
    (rows: NotificationRow[]) => {
      const fresh: NotificationRow[] = [];
      const quietRead: string[] = [];
      for (const r of rows) {
        if (r.read_at) continue;
        const claimed = r.kind === "chat_waiting" && Boolean(r.data.claimed_by);
        if (claimed && r.data.claimed_by_id === userId) {
          quietRead.push(r.id); // I took it myself
        } else if (shown.current.has(r.id)) {
          setItems((prev) => prev.map((i) => (i.id === r.id ? { ...i, ...r, busy: false } : i)));
          if (claimed) setTimeout(() => markRead([r.id]), TAKEN_CLOSE_MS);
        } else if (claimed) {
          quietRead.push(r.id); // already taken before I saw it - nothing to do
        } else {
          shown.current.add(r.id);
          fresh.push(r);
        }
      }
      markRead(quietRead);
      if (!fresh.length) return;
      setItems((prev) =>
        [...fresh, ...prev].sort((a, b) => b.created_at.localeCompare(a.created_at)),
      );
      if (!first.current) {
        chime();
        if (
          typeof Notification !== "undefined" &&
          Notification.permission === "granted" &&
          document.visibilityState !== "visible"
        ) {
          for (const r of fresh.slice(0, 2)) {
            try {
              new Notification(`${r.body}: ${r.data.ticket_key ?? ""}`, {
                body: r.data.member ? `${r.data.member} – ${r.title}` : r.title,
                tag: r.id,
              });
            } catch {
              /* ignore */
            }
          }
        }
      }
    },
    [userId, markRead],
  );

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from("notifications")
      .select("*")
      .eq("user_id", userId)
      .is("read_at", null)
      .gt("created_at", new Date(Date.now() - 3 * 86_400_000).toISOString())
      .order("created_at", { ascending: false })
      .limit(10);
    if (!error && data) receive(data as NotificationRow[]);
    first.current = false;
  }, [supabase, userId, receive]);

  useEffect(() => {
    let alive = true;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    void (async () => {
      await load();
      await supabase.auth.getSession(); // Realtime uses the signed-in session
      if (!alive) return;
      const filter = `user_id=eq.${userId}`;
      channel = supabase
        .channel(`notify-${userId}`)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter }, (p) =>
          receive([p.new as NotificationRow]),
        )
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "notifications", filter }, (p) =>
          receive([p.new as NotificationRow]),
        )
        .subscribe();
    })();

    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, POLL_MS);
    const onFocus = () => void load();
    window.addEventListener("focus", onFocus);

    return () => {
      alive = false;
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [supabase, userId, load, receive]);

  // Pop-ups already on screen: re-check every poll whether a waiting chat was taken
  useEffect(() => {
    const waiting = items.filter((i) => i.kind === "chat_waiting" && !i.data.claimed_by).map((i) => i.id);
    if (!waiting.length) return;
    const t = setInterval(async () => {
      const { data } = await supabase.from("notifications").select("*").in("id", waiting);
      if (data) receive(data as NotificationRow[]);
    }, 5_000);
    return () => clearInterval(t);
  }, [items, supabase, receive]);

  const open = (n: Item) => {
    markRead([n.id]);
    if (n.data.source === "chat" && n.ticket_id) router.push(`/chats?t=${n.ticket_id}`);
    else if (n.data.ticket_key) router.push(`/tickets/${n.data.ticket_key}`);
  };

  const pickUp = async (n: Item) => {
    if (!n.ticket_id) return;
    setItems((prev) => prev.map((i) => (i.id === n.id ? { ...i, busy: true, error: undefined } : i)));
    const res = await claimChat(n.ticket_id);
    if (res.ok) {
      markRead([n.id]);
      router.push(`/chats?t=${n.ticket_id}`);
    } else if (res.by) {
      setItems((prev) =>
        prev.map((i) =>
          i.id === n.id ? { ...i, busy: false, data: { ...i.data, claimed_by: res.by } } : i,
        ),
      );
      setTimeout(() => markRead([n.id]), TAKEN_CLOSE_MS);
    } else {
      setItems((prev) =>
        prev.map((i) => (i.id === n.id ? { ...i, busy: false, error: res.error ?? "Please try again." } : i)),
      );
    }
  };

  if (!items.length) return null;
  const visible = items.slice(0, MAX_SHOWN);
  const canAskDesktop = typeof Notification !== "undefined" && Notification.permission === "default";

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed right-4 bottom-4 z-[60] flex w-[22rem] max-w-[calc(100vw-2rem)] flex-col gap-3"
    >
      {visible.map((n) => {
        const waiting = n.kind === "chat_waiting";
        const taken = takenElsewhere(n) || (waiting && Boolean(n.data.claimed_by));
        const chat = n.data.source === "chat";
        const Icon = waiting ? Headset : chat ? MessageCircle : Ticket;
        const accent = taken
          ? "from-slate-300 to-slate-400"
          : waiting
            ? "from-amber-400 via-orange-500 to-rose-500"
            : chat
              ? "from-lime-400 to-emerald-600"
              : "from-blue-500 via-indigo-500 to-violet-600";

        return (
          <div
            key={n.id}
            role="status"
            className={cn(
              "animate-toast-in pointer-events-auto overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-slate-200 transition-opacity",
              taken ? "opacity-90 shadow-slate-400/30" : "shadow-indigo-500/25",
            )}
          >
            <div className={cn("h-1.5 bg-gradient-to-r", accent)} />
            <div className="flex gap-3 p-4">
              <span
                className={cn(
                  "flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-md",
                  accent,
                  waiting && !taken && "animate-pulse",
                )}
              >
                {taken ? <Hand className="size-5" aria-hidden="true" /> : <Icon className="size-5" aria-hidden="true" />}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-ink text-sm font-bold">
                    {taken ? "Chat already picked up" : n.body}
                  </p>
                  <button
                    type="button"
                    onClick={() => markRead([n.id])}
                    className="text-muted hover:text-ink -mt-1 -mr-1 rounded-lg p-1 hover:bg-slate-100"
                  >
                    <X className="size-4" aria-hidden="true" />
                    <span className="sr-only">Dismiss</span>
                  </button>
                </div>

                {taken ? (
                  <p className="mt-1 text-sm text-slate-600">
                    <strong className="text-ink">{n.data.claimed_by}</strong> already picked up{" "}
                    <span className="font-mono">{n.data.ticket_key}</span>
                    {n.data.member ? ` (${n.data.member})` : ""}. You can ignore this chat.
                  </p>
                ) : (
                  <>
                    <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="text-ink font-mono font-semibold">{n.data.ticket_key}</span>
                      {n.data.priority && <PriorityBadge priority={n.data.priority} showLabel />}
                    </p>
                    {n.data.member && (
                      <p className="text-ink mt-1 text-sm font-semibold">{n.data.member}</p>
                    )}
                    <p className="text-ink mt-0.5 line-clamp-2 text-sm">{n.title.replace(/^Chat: /, "")}</p>
                    <p className="text-muted mt-1 text-xs">
                      {waiting ? "Waiting for a CS agent · " : n.data.by ? `By ${n.data.by} · ` : ""}
                      {ago(n.created_at)}
                    </p>
                    {n.error && <p className="mt-1 text-xs text-red-600">{n.error}</p>}
                    <div className="mt-3 flex items-center gap-2">
                      {waiting ? (
                        <button
                          type="button"
                          disabled={n.busy}
                          onClick={() => void pickUp(n)}
                          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-gradient-to-r from-orange-500 to-rose-500 px-3.5 text-sm font-bold text-white shadow-md hover:from-orange-600 hover:to-rose-600 disabled:opacity-60"
                        >
                          {n.busy ? (
                            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                          ) : (
                            <Headset className="size-4" aria-hidden="true" />
                          )}
                          Pick up
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => open(n)}
                          className="from-brand-600 inline-flex h-8 items-center rounded-lg bg-gradient-to-r to-indigo-600 px-3 text-sm font-semibold text-white shadow-sm hover:to-indigo-700"
                        >
                          {chat ? "Open chat" : "Open ticket"}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => markRead([n.id])}
                        className="text-muted hover:text-ink h-8 rounded-lg px-2.5 text-sm font-medium hover:bg-slate-100"
                      >
                        {waiting ? "Ignore" : "Dismiss"}
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        );
      })}

      {(items.length > MAX_SHOWN || canAskDesktop) && (
        <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-2 text-xs">
          {canAskDesktop && (
            <button
              type="button"
              onClick={() => void Notification.requestPermission()}
              className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1.5 font-semibold text-blue-700 shadow ring-1 ring-blue-200 hover:bg-blue-50"
            >
              <BellRing className="size-3.5" aria-hidden="true" />
              Turn on desktop alerts
            </button>
          )}
          {items.length > MAX_SHOWN && (
            <button
              type="button"
              onClick={() => markRead(items.map((i) => i.id))}
              className="text-ink rounded-full bg-white px-3 py-1.5 font-semibold shadow ring-1 ring-slate-200 hover:bg-slate-50"
            >
              +{items.length - MAX_SHOWN} more · Dismiss all
            </button>
          )}
        </div>
      )}
    </div>
  );
}
