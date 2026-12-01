"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BellRing, MessageCircle, Ticket, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { PRIORITY_LABELS } from "@/lib/labels";
import { PriorityBadge } from "@/components/tickets/badges";
import { cn } from "@/lib/utils";
import type { NotificationRow } from "@/types/database";

const MAX_SHOWN = 3;
const POLL_MS = 20_000;

/** Short two-tone chime (ignored if the browser blocks sound). */
function chime() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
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
 * Corner pop-ups for "ticket assigned to you". Live via Supabase Realtime,
 * with a 20-second check as a fallback. Unread ones from the last 3 days
 * also pop up when the app is opened.
 */
export function NotificationPopups({ userId }: { userId: string }) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [items, setItems] = useState<NotificationRow[]>([]);
  const seen = useRef(new Set<string>());
  const first = useRef(true);

  const add = useCallback((rows: NotificationRow[]) => {
    const fresh = rows.filter((r) => !r.read_at && !seen.current.has(r.id));
    if (!fresh.length) return;
    fresh.forEach((r) => seen.current.add(r.id));
    setItems((prev) =>
      [...fresh, ...prev].sort((a, b) => b.created_at.localeCompare(a.created_at)),
    );
    if (!first.current) {
      chime();
      // Desktop alert when the tab is in the background (if allowed)
      if (
        typeof Notification !== "undefined" &&
        Notification.permission === "granted" &&
        document.visibilityState !== "visible"
      ) {
        for (const r of fresh.slice(0, 2)) {
          try {
            new Notification(`${r.body}: ${r.data.ticket_key ?? ""}`, { body: r.title, tag: r.id });
          } catch {
            /* ignore */
          }
        }
      }
    }
  }, []);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from("notifications")
      .select("*")
      .eq("user_id", userId)
      .is("read_at", null)
      .gt("created_at", new Date(Date.now() - 3 * 86_400_000).toISOString())
      .order("created_at", { ascending: false })
      .limit(10);
    if (!error && data) add(data as NotificationRow[]);
    first.current = false;
  }, [supabase, userId, add]);

  useEffect(() => {
    let alive = true;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    void (async () => {
      await load();
      // make sure Realtime uses the signed-in session
      await supabase.auth.getSession();
      if (!alive) return;
      channel = supabase
        .channel(`notify-${userId}`)
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` },
          (payload) => add([payload.new as NotificationRow]),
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
  }, [supabase, userId, load, add]);

  const markRead = (ids: string[]) => {
    setItems((prev) => prev.filter((i) => !ids.includes(i.id)));
    void supabase
      .from("notifications")
      .update({ read_at: new Date().toISOString() })
      .in("id", ids);
  };

  const open = (n: NotificationRow) => {
    markRead([n.id]);
    if (n.data.source === "chat" && n.ticket_id) router.push(`/chats?t=${n.ticket_id}`);
    else if (n.data.ticket_key) router.push(`/tickets/${n.data.ticket_key}`);
  };

  if (!items.length) return null;
  const shown = items.slice(0, MAX_SHOWN);
  const canAskDesktop =
    typeof Notification !== "undefined" && Notification.permission === "default";

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed right-4 bottom-4 z-[60] flex w-[22rem] max-w-[calc(100vw-2rem)] flex-col gap-3"
    >
      {shown.map((n) => {
        const chat = n.data.source === "chat";
        const Icon = chat ? MessageCircle : Ticket;
        return (
          <div
            key={n.id}
            role="status"
            className="animate-toast-in pointer-events-auto overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 shadow-indigo-500/25 ring-slate-200"
          >
            <div className={cn("h-1.5 bg-gradient-to-r", chat ? "from-lime-400 to-emerald-600" : "from-blue-500 via-indigo-500 to-violet-600")} />
            <div className="flex gap-3 p-4">
              <span
                className={cn(
                  "flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-md",
                  chat ? "from-lime-400 to-emerald-600" : "from-sky-400 to-indigo-600",
                )}
              >
                <Icon className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-ink text-sm font-bold">{n.body}</p>
                  <button
                    type="button"
                    onClick={() => markRead([n.id])}
                    className="text-muted hover:text-ink -mt-1 -mr-1 rounded-lg p-1 hover:bg-slate-100"
                  >
                    <X className="size-4" aria-hidden="true" />
                    <span className="sr-only">Dismiss</span>
                  </button>
                </div>
                <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="text-ink font-mono font-semibold">{n.data.ticket_key}</span>
                  {n.data.priority && (
                    <span title={PRIORITY_LABELS[n.data.priority]}>
                      <PriorityBadge priority={n.data.priority} showLabel />
                    </span>
                  )}
                </p>
                <p className="text-ink mt-1 line-clamp-2 text-sm">{n.title}</p>
                <p className="text-muted mt-1 text-xs">
                  {n.data.by ? `By ${n.data.by} · ` : ""}
                  {ago(n.created_at)}
                </p>
                <div className="mt-3 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => open(n)}
                    className="from-brand-600 inline-flex h-8 items-center rounded-lg bg-gradient-to-r to-indigo-600 px-3 text-sm font-semibold text-white shadow-sm hover:to-indigo-700"
                  >
                    {chat ? "Open chat" : "Open ticket"}
                  </button>
                  <button
                    type="button"
                    onClick={() => markRead([n.id])}
                    className="text-muted hover:text-ink h-8 rounded-lg px-2.5 text-sm font-medium hover:bg-slate-100"
                  >
                    Dismiss
                  </button>
                </div>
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
