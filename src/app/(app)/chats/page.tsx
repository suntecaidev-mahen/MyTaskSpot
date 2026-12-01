import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, CreditCard, ExternalLink, Lock, Mail, MessagesSquare } from "lucide-react";
import { isStaff, requireUser } from "@/lib/auth";
import { listChats } from "@/lib/data/chats";
import { getAttachments, getComments } from "@/lib/data/comments";
import { getStaffOptions } from "@/lib/data/tickets";
import { Alert } from "@/components/ui/alert";
import { PageHeader } from "@/components/ui/card";
import { LocalTime } from "@/components/ui/local-time";
import { Avatar } from "@/components/layout/user-menu";
import { LevelBadge, PriorityBadge, StatusBadge } from "@/components/tickets/badges";
import {
  ChatReplyBox,
  EndChatButton,
  ChatAssignSelect,
  LiveRefresh,
  MarkChatRead,
  PickUpButton,
} from "@/components/chat/staff-chat-parts";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Live chats" };

export default async function ChatsPage({ searchParams }: PageProps<"/chats">) {
  const user = await requireUser();
  if (!isStaff(user.role)) redirect("/dashboard?denied=1");
  const sp = await searchParams;
  const view = sp.view === "all" ? "all" : "open";
  const mine = sp.mine === "1";
  const selectedId = typeof sp.t === "string" ? sp.t : "";

  let chats: Awaited<ReturnType<typeof listChats>> = [];
  let loadError: string | null = null;
  try {
    chats = await listChats(view, user.id, mine);
  } catch (e) {
    loadError = e instanceof Error ? e.message : "Could not load chats.";
  }
  // eslint-disable-next-line react-hooks/purity -- server render time for "online" dots
  const now = Date.now();
  const online = (seen: string, status: string) =>
    status === "open" && now - Date.parse(seen) < 60_000;

  const selected = chats.find((c) => c.ticket_id === selectedId) ?? null;
  const [comments, attachments, staffOptions] = selected
    ? await Promise.all([
        getComments(selected.ticket_id),
        getAttachments(selected.ticket_id),
        getStaffOptions(),
      ])
    : [[], [], []];
  const latestMember =
    selected?.member_last_message_at ?? "";

  const qs = (extra: Record<string, string>) => {
    const p = new URLSearchParams();
    if (view === "all") p.set("view", "all");
    if (mine) p.set("mine", "1");
    for (const [k, v] of Object.entries(extra)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    const s = p.toString();
    return s ? `/chats?${s}` : "/chats";
  };

  return (
    <>
      <LiveRefresh seconds={5} />
      <PageHeader
        title="Live chats"
        description="Members chatting from the website or the chat link. Each chat is a ticket — replies here are sent to the member instantly."
      />

      {loadError ? (
        <Alert tone="warning">
          Live chat needs the database update <strong>012_live_chat.sql</strong>. Run it in the
          Supabase SQL Editor, then reload this page.
          <span className="mt-1 block text-xs opacity-80">{loadError}</span>
        </Alert>
      ) : (
        <div className="grid gap-4 lg:h-[calc(100vh-14rem)] lg:grid-cols-[22rem_1fr]">
          {/* Chat list */}
          <section
            className={cn(
              "bg-surface flex min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-200/80 shadow-sm",
              selected && "hidden lg:flex",
            )}
          >
            <div className="border-line flex flex-wrap items-center gap-1 border-b bg-gradient-to-r from-blue-50/70 to-white p-2">
              {(
                [
                  ["open", "Open"],
                  ["all", "All"],
                ] as const
              ).map(([v, label]) => (
                <Link
                  key={v}
                  href={qs({ view: v === "all" ? "all" : "", t: "" })}
                  className={cn(
                    "rounded-lg px-3 py-1.5 text-sm font-medium",
                    view === v ? "bg-brand-600 text-white shadow-sm" : "text-muted hover:bg-white hover:text-ink",
                  )}
                >
                  {label}
                </Link>
              ))}
              <Link
                href={qs({ mine: mine ? "" : "1", t: "" })}
                className={cn(
                  "ml-auto rounded-lg px-3 py-1.5 text-sm font-medium",
                  mine ? "bg-violet-600 text-white shadow-sm" : "text-muted hover:bg-white hover:text-ink",
                )}
              >
                Assigned to me
              </Link>
            </div>
            {chats.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
                <Image src="/illustrations/all-clear.svg" alt="" width={160} height={110} unoptimized className="h-24 w-auto" />
                <p className="text-muted mt-2 text-sm">No chats here right now.</p>
              </div>
            ) : (
              <ul className="divide-line flex-1 divide-y overflow-y-auto">
                {chats.map((c) => {
                  const active = c.ticket_id === selectedId;
                  return (
                    <li key={c.id}>
                      <Link
                        href={qs({ t: c.ticket_id })}
                        className={cn(
                          "flex gap-3 px-3 py-3 transition-colors",
                          active ? "bg-brand-50" : "hover:bg-slate-50",
                        )}
                      >
                        <span className="relative">
                          <Avatar name={c.member_name} className="size-10 text-sm" />
                          {online(c.member_last_seen_at, c.status) && (
                            <span title="In the chat now" className="absolute -right-0.5 -bottom-0.5 size-3 rounded-full bg-emerald-500 ring-2 ring-white" />
                          )}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center justify-between gap-2">
                            <span className={cn("truncate text-sm", c.unread ? "text-ink font-bold" : "text-ink font-medium")}>
                              {c.member_name}
                            </span>
                            <span className="text-muted shrink-0 text-xs">
                              <LocalTime iso={c.member_last_message_at} format="relative" />
                            </span>
                          </span>
                          <span className="text-muted block truncate text-xs">
                            {c.ticket?.ticket_key} · {c.ticket?.title.replace(/^Chat: /, "")}
                          </span>
                          <span className="mt-1 flex items-center gap-1.5">
                            {c.ticket && <StatusBadge status={c.ticket.status} />}
                            {c.status === "ended" && (
                              <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-500">Chat ended</span>
                            )}
                            {c.ticket && !c.ticket.assignee_id && c.ticket.status !== "resolved" && c.ticket.status !== "closed" && (
                              <span className="rounded-md bg-orange-100 px-1.5 py-0.5 text-[11px] font-bold text-orange-700">
                                Waiting
                              </span>
                            )}
                            {c.unread && (
                              <span className="ml-auto rounded-full bg-rose-500 px-2 py-0.5 text-[11px] font-bold text-white">New</span>
                            )}
                          </span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Conversation */}
          <section
            className={cn(
              "bg-surface flex min-h-[60vh] flex-col overflow-hidden rounded-2xl border border-slate-200/80 shadow-sm",
              !selected && "hidden lg:flex",
            )}
          >
            {!selected ? (
              <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
                <span className="flex size-16 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-400 to-indigo-600 text-white shadow-lg">
                  <MessagesSquare className="size-8" aria-hidden="true" />
                </span>
                <p className="text-ink mt-4 font-semibold">Pick a chat</p>
                <p className="text-muted mt-1 max-w-xs text-sm">
                  New member messages show a red <strong>New</strong> label. The list updates by itself.
                </p>
              </div>
            ) : (
              <>
                <MarkChatRead sessionId={selected.id} latest={latestMember} />
                <header className="bg-hero flex flex-wrap items-center gap-3 px-4 py-3 text-white">
                  <Link href={qs({ t: "" })} className="rounded-lg p-1 hover:bg-white/15 lg:hidden">
                    <ArrowLeft className="size-5" aria-hidden="true" />
                    <span className="sr-only">Back to chats</span>
                  </Link>
                  <Avatar name={selected.member_name} className="size-10 text-sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold">
                      {selected.member_name}
                      {online(selected.member_last_seen_at, selected.status) && (
                        <span className="ml-2 rounded-full bg-emerald-400/90 px-2 py-0.5 text-[11px] font-semibold text-emerald-950">
                          In chat now
                        </span>
                      )}
                    </p>
                    <p className="flex flex-wrap gap-x-3 text-xs text-blue-100">
                      <span className="inline-flex items-center gap-1">
                        <CreditCard className="size-3.5" aria-hidden="true" /> {selected.loyalty_card}
                      </span>
                      <span className="inline-flex items-center gap-1 break-all">
                        <Mail className="size-3.5" aria-hidden="true" /> {selected.member_email}
                      </span>
                    </p>
                  </div>
                  {selected.contact_id && (
                    <Link
                      href={`/customers/${selected.contact_id}`}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-white/15 px-2.5 text-sm font-semibold ring-1 ring-white/30 hover:bg-white/25"
                    >
                      Profile
                    </Link>
                  )}
                  {selected.ticket && (
                    <Link
                      href={`/tickets/${selected.ticket.ticket_key}`}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-white/15 px-2.5 text-sm font-semibold ring-1 ring-white/30 hover:bg-white/25"
                    >
                      {selected.ticket.ticket_key}
                      <ExternalLink className="size-3.5" aria-hidden="true" />
                    </Link>
                  )}
                </header>
                {selected.ticket && (
                  <div className="border-line flex flex-wrap items-center gap-2 border-b bg-slate-50 px-4 py-2 text-xs">
                    <PriorityBadge priority={selected.ticket.priority} showLabel />
                    <StatusBadge status={selected.ticket.status} />
                    <LevelBadge level={selected.ticket.support_level} showTeam />
                    <ChatAssignSelect
                      ticketId={selected.ticket_id}
                      value={selected.ticket.assignee_id ?? ""}
                      currentName={selected.ticket.assignee_name}
                      staff={staffOptions.map((s) => ({
                        id: s.id,
                        name: s.full_name || s.email,
                        level: s.role === "admin" ? "Admin" : (s.support_level ?? "L1"),
                        away: s.role === "agent" && !s.is_available,
                      }))}
                    />
                    <span className="ml-auto flex items-center gap-2">
                      {!selected.ticket.assignee_id &&
                        selected.ticket.status !== "resolved" &&
                        selected.ticket.status !== "closed" && (
                          <PickUpButton ticketId={selected.ticket_id} />
                        )}
                      {selected.status === "open" && <EndChatButton sessionId={selected.id} />}
                    </span>
                  </div>
                )}

                <div className="flex-1 space-y-3 overflow-y-auto bg-gradient-to-b from-slate-50 to-white px-4 py-4">
                  <p className="mx-auto max-w-md rounded-2xl bg-blue-50 px-4 py-2 text-center text-xs text-blue-900">
                    Chat started <LocalTime iso={selected.created_at} />
                  </p>
                  {selected.ticket && (
                    <div className="flex flex-col items-start">
                      <span className="text-muted mb-1 px-1 text-[11px]">
                        {selected.member_name} · issue
                      </span>
                      <div className="max-w-[80%] rounded-2xl rounded-bl-md bg-white px-3.5 py-2.5 text-sm whitespace-pre-wrap text-slate-900 shadow-sm ring-1 ring-slate-200">
                        {selected.ticket.description.split("\n\n").slice(1).join("\n\n").trim() ||
                          selected.ticket.description}
                      </div>
                    </div>
                  )}
                  {comments.map((c) => {
                    const member = c.authorKind === "client";
                    const internal = c.visibility === "internal";
                    const files = attachments.filter((a) => a.comment_id === c.id);
                    return (
                      <div key={c.id} className={cn("flex flex-col", member ? "items-start" : "items-end")}>
                        <span className="text-muted mb-1 px-1 text-[11px]">
                          {c.authorName} · <LocalTime iso={c.created_at} format="relative" />
                          {internal && (
                            <span className="ml-1 inline-flex items-center gap-0.5 font-semibold text-amber-700">
                              <Lock className="size-3" aria-hidden="true" /> internal
                            </span>
                          )}
                        </span>
                        <div
                          className={cn(
                            "max-w-[80%] rounded-2xl px-3.5 py-2.5 text-sm whitespace-pre-wrap shadow-sm",
                            member
                              ? "rounded-bl-md bg-white text-slate-900 ring-1 ring-slate-200"
                              : internal
                                ? "rounded-br-md bg-amber-50 text-amber-950 ring-1 ring-amber-200"
                                : "from-brand-600 rounded-br-md bg-gradient-to-br to-indigo-600 text-white",
                          )}
                        >
                          {c.body}
                          {files.length > 0 && (
                            <div className="mt-2 grid gap-1.5">
                              {files.map((f) =>
                                !f.url ? null : f.content_type?.startsWith("video/") ? (
                                  <video key={f.id} src={f.url} controls preload="metadata" className="max-h-72 w-full rounded-xl bg-black" />
                                ) : f.content_type?.startsWith("image/") ? (
                                  <a key={f.id} href={f.url} target="_blank" rel="noopener noreferrer">
                                    {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL */}
                                    <img src={f.url} alt={f.file_name} className="max-h-72 rounded-xl object-cover" />
                                  </a>
                                ) : (
                                  <a key={f.id} href={f.url} target="_blank" rel="noopener noreferrer" className="underline">
                                    {f.file_name}
                                  </a>
                                ),
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="border-line border-t bg-white p-3">
                  <ChatReplyBox ticketId={selected.ticket_id} disabled={selected.status === "ended"} />
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </>
  );
}
