"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  LogOut,
  Paperclip,
  Plus,
  Search,
  SendHorizontal,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { Avatar } from "@/components/layout/user-menu";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import type {
  AvatarStyle,
  DirectoryPerson,
  TeamChatSummary,
  TeamFileRow,
  TeamMessageRow,
} from "@/types/database";

const BUCKET = "team-chat";
const MAX_BYTES = 20 * 1024 * 1024;
const MAX_FILES = 5;
const ACCEPT = [
  "image/png", "image/jpeg", "image/gif", "image/webp", "image/heic",
  "video/mp4", "video/webm", "video/quicktime",
  "application/pdf", "text/plain", "text/csv",
  "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint", "application/vnd.openxmlformats-officedocument.presentationml.presentation",
];
const ACCEPT_ATTR = `${ACCEPT.join(",")},.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv`;

type FileView = TeamFileRow & { url: string | null };
type Me = { id: string; name: string; avatar: AvatarStyle; staff: boolean; admin: boolean };

const timeFmt = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });
const dayFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

function safeName(name: string) {
  return name.normalize("NFKD").replace(/[^\w.\- ]+/g, "").replace(/\s+/g, "_").slice(-80) || "file";
}
function fileOk(f: File) {
  if (f.size > MAX_BYTES) return `"${f.name}" is larger than 20 MB.`;
  const ext = f.name.split(".").pop()?.toLowerCase() ?? "";
  const extOk = ["pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "csv"].includes(ext);
  if (!ACCEPT.includes(f.type) && !extOk)
    return `"${f.name}" isn't supported. Send documents (PDF, Word, Excel, PowerPoint, text), images or videos.`;
  return null;
}
const sizeText = (b: number) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

function chatTitle(c: TeamChatSummary) {
  return c.kind === "group" ? (c.name ?? "Group") : (c.other_name ?? "Chat");
}
function preview(c: TeamChatSummary, meName: string) {
  if (!c.last_body && !c.last_has_files) return "No messages yet";
  const who = c.kind === "group" && c.last_sender ? `${c.last_sender === meName ? "You" : c.last_sender.split(" ")[0]}: ` : "";
  return `${who}${c.last_body || "📎 File"}`;
}

export function TeamChat({ me, initialChats }: { me: Me; initialChats: TeamChatSummary[] }) {
  const router = useRouter();
  const params = useSearchParams();
  const supabase = useMemo(() => createClient(), []);
  const [chats, setChats] = useState(initialChats);
  const [selected, setSelected] = useState<string | null>(params.get("c"));
  const [messages, setMessages] = useState<TeamMessageRow[]>([]);
  const [files, setFiles] = useState<FileView[]>([]);
  const [directory, setDirectory] = useState<DirectoryPerson[]>([]);
  const [members, setMembers] = useState<{ user_id: string; role: string }[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(Boolean(params.get("c")));
  const [dialog, setDialog] = useState<null | "new" | "add">(null);
  const [filter, setFilter] = useState("");
  const selectedRef = useRef(selected);
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    selectedRef.current = selected;
  }, [selected]);

  const names = useMemo(() => {
    const m = new Map<string, { name: string; avatar: AvatarStyle }>();
    for (const p of directory) m.set(p.id, { name: p.full_name, avatar: (p.avatar as AvatarStyle) ?? "initials" });
    m.set(me.id, { name: me.name, avatar: me.avatar });
    return m;
  }, [directory, me]);

  const refreshChats = useCallback(async () => {
    const { data } = await supabase.rpc("my_team_chats");
    if (data) setChats(data as TeamChatSummary[]);
  }, [supabase]);

  const markRead = useCallback(
    async (conv: string) => {
      await supabase
        .from("conversation_members")
        .update({ last_read_at: new Date().toISOString() })
        .eq("conversation_id", conv)
        .eq("user_id", me.id);
      setChats((prev) => prev.map((c) => (c.id === conv ? { ...c, unread: 0 } : c)));
      router.refresh(); // sidebar badge
    },
    [supabase, me.id, router],
  );

  const loadFiles = useCallback(
    async (conv: string) => {
      const { data } = await supabase.from("team_message_files").select("*").eq("conversation_id", conv);
      const rows = (data ?? []) as TeamFileRow[];
      if (!rows.length) return setFiles([]);
      const { data: signed } = await supabase.storage.from(BUCKET).createSignedUrls(rows.map((r) => r.storage_path), 3600);
      const urls = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));
      if (selectedRef.current === conv) setFiles(rows.map((r) => ({ ...r, url: urls.get(r.storage_path) ?? null })));
    },
    [supabase],
  );

  const loadConversation = useCallback(
    async (conv: string) => {
      const [{ data: msgs }, { data: mem }] = await Promise.all([
        supabase.from("team_messages").select("*").eq("conversation_id", conv).order("created_at", { ascending: true }).limit(500),
        supabase.from("conversation_members").select("user_id, role").eq("conversation_id", conv),
      ]);
      if (selectedRef.current !== conv) return;
      setMessages((msgs ?? []) as TeamMessageRow[]);
      setMembers(mem ?? []);
      setLoadingMsgs(false);
      await loadFiles(conv);
      await markRead(conv);
    },
    [supabase, loadFiles, markRead],
  );

  // Directory once
  useEffect(() => {
    void (async () => {
      const { data } = await supabase.rpc("chat_directory");
      if (data) setDirectory(data as DirectoryPerson[]);
    })();
  }, [supabase]);

  // Open the selected chat
  useEffect(() => {
    if (!selected) return;
    void loadConversation(selected);
    const url = new URL(window.location.href);
    url.searchParams.set("c", selected);
    window.history.replaceState(null, "", url);
  }, [selected, loadConversation]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [messages.length, files.length, selected]);

  // Live: new messages anywhere I'm a member (RLS filters what I receive)
  useEffect(() => {
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let alive = true;
    void (async () => {
      await supabase.auth.getSession();
      if (!alive) return;
      channel = supabase
        .channel(`team-chat-${me.id}`)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "team_messages" }, (p) => {
          const m = p.new as TeamMessageRow;
          if (m.conversation_id === selectedRef.current) {
            setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
            setTimeout(() => void loadFiles(m.conversation_id), 1200);
            void markRead(m.conversation_id);
          }
          void refreshChats();
        })
        .subscribe();
    })();
    // fallback check
    const t = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      void refreshChats();
      const conv = selectedRef.current;
      if (conv)
        void (async () => {
          const { data } = await supabase.from("team_messages").select("*").eq("conversation_id", conv).order("created_at", { ascending: true }).limit(500);
          if (data && selectedRef.current === conv) {
            setMessages((prev) => (data.length !== prev.length ? (data as TeamMessageRow[]) : prev));
          }
        })();
    }, 15_000);
    return () => {
      alive = false;
      clearInterval(t);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [supabase, me.id, refreshChats, loadFiles, markRead]);

  const current = chats.find((c) => c.id === selected) ?? null;
  const isOwner = members.some((m) => m.user_id === me.id && m.role === "owner");
  const shownChats = chats.filter((c) => chatTitle(c).toLowerCase().includes(filter.toLowerCase()));

  const openChat = (id: string) => {
    if (id === selected) return;
    setMessages([]);
    setFiles([]);
    setLoadingMsgs(true);
    setSelected(id);
  };

  return (
    <div className="grid gap-4 lg:h-[calc(100vh-14rem)] lg:grid-cols-[21rem_1fr]">
      {/* ---------------- Chat list ---------------- */}
      <section
        className={cn(
          "bg-surface flex min-h-[60vh] flex-col overflow-hidden rounded-2xl border border-slate-200/80 shadow-sm lg:min-h-0",
          selected && "hidden lg:flex",
        )}
      >
        <div className="border-line flex items-center gap-2 border-b bg-gradient-to-r from-blue-50/70 to-white p-3">
          <div className="relative flex-1">
            <Search className="text-muted pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" aria-hidden="true" />
            <input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Search chats"
              aria-label="Search chats"
              className="border-line h-9 w-full rounded-xl border bg-white pr-3 pl-9 text-sm focus:outline-2 focus:outline-blue-500"
            />
          </div>
          <button
            type="button"
            onClick={() => setDialog("new")}
            className="from-brand-600 flex h-9 items-center gap-1 rounded-xl bg-gradient-to-r to-indigo-600 px-3 text-sm font-semibold text-white shadow-md"
          >
            <Plus className="size-4" aria-hidden="true" /> New
          </button>
        </div>
        {shownChats.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
            <span className="flex size-14 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-400 to-fuchsia-600 text-white shadow-lg">
              <Users className="size-7" aria-hidden="true" />
            </span>
            <p className="text-ink mt-3 font-semibold">No chats yet</p>
            <p className="text-muted mt-1 text-sm">Click <strong>New</strong> to message a colleague{me.staff ? " or create a group" : ""}.</p>
          </div>
        ) : (
          <ul className="divide-line flex-1 divide-y overflow-y-auto">
            {shownChats.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => openChat(c.id)}
                  className={cn("flex w-full gap-3 px-3 py-3 text-left transition-colors", c.id === selected ? "bg-brand-50" : "hover:bg-slate-50")}
                >
                  {c.kind === "group" ? (
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-violet-400 to-fuchsia-600 text-white ring-2 ring-white">
                      <Users className="size-5" aria-hidden="true" />
                    </span>
                  ) : (
                    <Avatar name={c.other_name ?? "?"} avatar={(c.other_avatar as AvatarStyle) ?? "initials"} className="size-10 text-sm" />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className={cn("text-ink truncate text-sm", c.unread ? "font-bold" : "font-medium")}>{chatTitle(c)}</span>
                      <span className="text-muted shrink-0 text-[11px]">{timeFmt.format(new Date(c.last_message_at))}</span>
                    </span>
                    <span className="flex items-center gap-2">
                      <span className={cn("block flex-1 truncate text-xs", c.unread ? "text-ink font-medium" : "text-muted")}>{preview(c, me.name)}</span>
                      {c.unread > 0 && (
                        <span className="min-w-5 rounded-full bg-rose-500 px-1.5 text-center text-[11px] font-bold text-white">{c.unread}</span>
                      )}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* ---------------- Conversation ---------------- */}
      <section
        className={cn(
          "bg-surface flex min-h-[70vh] flex-col overflow-hidden rounded-2xl border border-slate-200/80 shadow-sm lg:min-h-0",
          !selected && "hidden lg:flex",
        )}
      >
        {!selected || !current ? (
          <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
            <span className="flex size-16 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-400 to-indigo-600 text-white shadow-lg">
              <Users className="size-8" aria-hidden="true" />
            </span>
            <p className="text-ink mt-4 font-semibold">Team chat</p>
            <p className="text-muted mt-1 max-w-xs text-sm">Message colleagues and share documents, images and videos (up to 20 MB each).</p>
          </div>
        ) : (
          <>
            <header className="bg-hero flex items-center gap-3 px-4 py-3 text-white">
              <button type="button" onClick={() => setSelected(null)} className="rounded-lg p-1 hover:bg-white/15 lg:hidden">
                <ArrowLeft className="size-5" aria-hidden="true" />
                <span className="sr-only">Back</span>
              </button>
              {current.kind === "group" ? (
                <span className="flex size-10 items-center justify-center rounded-full bg-white/20 ring-2 ring-white/50">
                  <Users className="size-5" aria-hidden="true" />
                </span>
              ) : (
                <Avatar name={current.other_name ?? "?"} avatar={(current.other_avatar as AvatarStyle) ?? "initials"} className="size-10 text-sm" />
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold">{chatTitle(current)}</p>
                <p className="truncate text-xs text-blue-100">
                  {current.kind === "group"
                    ? members.map((m) => (m.user_id === me.id ? "You" : (names.get(m.user_id)?.name.split(" ")[0] ?? "Member"))).join(", ")
                    : current.other_role === "requester"
                      ? "Requester"
                      : current.other_role === "admin"
                        ? "Admin"
                        : "Customer Service"}
                </p>
              </div>
              {current.kind === "group" && (isOwner || me.admin) && (
                <button type="button" onClick={() => setDialog("add")} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-white/15 px-2.5 text-sm font-semibold ring-1 ring-white/30 hover:bg-white/25">
                  <UserPlus className="size-4" aria-hidden="true" /> Add
                </button>
              )}
              {current.kind === "group" && (
                <button
                  type="button"
                  title="Leave group"
                  onClick={async () => {
                    if (!window.confirm(`Leave "${current.name}"? You won't see its messages any more.`)) return;
                    await supabase.rpc("leave_team_group", { p_conv: current.id });
                    setSelected(null);
                    await refreshChats();
                  }}
                  className="rounded-lg p-2 text-blue-100 hover:bg-white/15 hover:text-white"
                >
                  <LogOut className="size-4" aria-hidden="true" />
                  <span className="sr-only">Leave group</span>
                </button>
              )}
            </header>

            <div className="flex-1 space-y-1 overflow-y-auto bg-gradient-to-b from-slate-50 to-white px-4 py-4">
              {loadingMsgs && messages.length === 0 ? (
                <div className="flex justify-center py-10 text-slate-400"><Loader2 className="size-6 animate-spin" aria-label="Loading" /></div>
              ) : messages.length === 0 ? (
                <p className="text-muted py-10 text-center text-sm">Say hello 👋</p>
              ) : (
                messages.map((m, i) => {
                  const mine = m.sender_id === me.id;
                  const prev = messages[i - 1];
                  const newDay = !prev || dayFmt.format(new Date(prev.created_at)) !== dayFmt.format(new Date(m.created_at));
                  const sameSender = prev && !newDay && prev.sender_id === m.sender_id && Date.parse(m.created_at) - Date.parse(prev.created_at) < 5 * 60_000;
                  const sender = names.get(m.sender_id ?? "") ?? { name: "Former member", avatar: "initials" as AvatarStyle };
                  const mFiles = files.filter((f) => f.message_id === m.id);
                  return (
                    <div key={m.id}>
                      {newDay && (
                        <p className="my-3 text-center text-[11px] font-semibold tracking-wide text-slate-400 uppercase">{dayFmt.format(new Date(m.created_at))}</p>
                      )}
                      <div className={cn("flex items-end gap-2", mine ? "justify-end" : "justify-start", !sameSender && "mt-3")}>
                        {!mine && (sameSender ? <span className="w-8 shrink-0" /> : <Avatar name={sender.name} avatar={sender.avatar} className="size-8 text-xs" />)}
                        <div className={cn("flex max-w-[78%] flex-col", mine ? "items-end" : "items-start")}>
                          {!sameSender && (
                            <span className="mb-0.5 px-1 text-[11px] text-slate-500">
                              {mine ? "You" : sender.name} · {timeFmt.format(new Date(m.created_at))}
                            </span>
                          )}
                          {m.body && (
                            <div
                              className={cn(
                                "rounded-2xl px-3.5 py-2 text-sm whitespace-pre-wrap shadow-sm",
                                mine ? "from-brand-600 rounded-br-md bg-gradient-to-br to-indigo-600 text-white" : "rounded-bl-md bg-white text-slate-900 ring-1 ring-slate-200",
                              )}
                            >
                              {m.body}
                            </div>
                          )}
                          {mFiles.length > 0 && (
                            <div className="mt-1 grid gap-1.5">
                              {mFiles.map((f) => <FileItem key={f.id} f={f} mine={mine} />)}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={bottom} />
            </div>

            <Composer
              key={current.id}
              conv={current.id}
              meId={me.id}
              onSent={async () => {
                await loadConversation(current.id);
                await refreshChats();
              }}
            />
          </>
        )}
      </section>

      {dialog === "new" && (
        <NewChatDialog
          me={me}
          directory={directory}
          onClose={() => setDialog(null)}
          onOpen={async (id) => {
            setDialog(null);
            await refreshChats();
            openChat(id);
          }}
        />
      )}
      {dialog === "add" && current && (
        <AddPeopleDialog
          conv={current.id}
          directory={directory.filter((p) => !members.some((m) => m.user_id === p.id))}
          onClose={() => setDialog(null)}
          onDone={async () => {
            setDialog(null);
            await loadConversation(current.id);
            await refreshChats();
          }}
        />
      )}
    </div>
  );
}

/* --------------------------------------------------------------------------- */
function FileItem({ f, mine }: { f: FileView; mine: boolean }) {
  if (f.url && f.content_type?.startsWith("image/"))
    return (
      <a href={f.url} target="_blank" rel="noopener noreferrer" className="block">
        {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL */}
        <img src={f.url} alt={f.file_name} className="max-h-64 rounded-xl object-cover shadow-sm ring-1 ring-slate-200" />
      </a>
    );
  if (f.url && f.content_type?.startsWith("video/"))
    return <video src={f.url} controls preload="metadata" className="max-h-72 w-72 max-w-full rounded-xl bg-black" />;
  const sheet = /\.(xlsx?|csv)$/i.test(f.file_name);
  const Icon = sheet ? FileSpreadsheet : FileText;
  return (
    <a
      href={f.url ?? undefined}
      target="_blank"
      rel="noopener noreferrer"
      download={f.file_name}
      className={cn(
        "flex w-72 max-w-full items-center gap-3 rounded-xl px-3 py-2.5 shadow-sm ring-1",
        mine ? "bg-indigo-50 ring-indigo-200" : "bg-white ring-slate-200",
      )}
    >
      <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-lg text-white", sheet ? "bg-emerald-600" : /\.pdf$/i.test(f.file_name) ? "bg-red-600" : "bg-blue-600")}>
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="text-ink block truncate text-sm font-medium">{f.file_name}</span>
        <span className="text-muted block text-xs">{sizeText(f.size_bytes)}</span>
      </span>
      <Download className="text-muted size-4 shrink-0" aria-label="Download" />
    </a>
  );
}

/* --------------------------------------------------------------------------- */
function Composer({ conv, meId, onSent }: { conv: string; meId: string; onSent: () => Promise<void> }) {
  const supabase = useMemo(() => createClient(), []);
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pick = (e: ChangeEvent<HTMLInputElement>) => {
    const next = [...picked, ...Array.from(e.target.files ?? [])];
    e.target.value = "";
    if (next.length > MAX_FILES) return setError(`You can send up to ${MAX_FILES} files at a time.`);
    const problem = next.map(fileOk).find(Boolean) ?? null;
    setError(problem);
    if (!problem) setPicked(next);
  };

  const send = async () => {
    if (busy || (!text.trim() && !picked.length)) return;
    setBusy(true);
    setError(null);
    try {
      // 1) upload files to the chat's private folder
      const uploaded: { path: string; f: File }[] = [];
      for (const f of picked) {
        const path = `${conv}/${crypto.randomUUID()}-${safeName(f.name)}`;
        const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, f, { contentType: f.type || undefined, upsert: false });
        if (upErr) throw new Error(`"${f.name}" could not be uploaded: ${upErr.message}`);
        uploaded.push({ path, f });
      }
      // 2) the message
      const { data: msg, error: mErr } = await supabase
        .from("team_messages")
        .insert({ conversation_id: conv, sender_id: meId, body: text.trim() })
        .select("id")
        .single();
      if (mErr || !msg) throw new Error(mErr?.message ?? "Message not sent.");
      // 3) link the files
      if (uploaded.length) {
        const { error: fErr } = await supabase.from("team_message_files").insert(
          uploaded.map(({ path, f }) => ({
            message_id: msg.id,
            conversation_id: conv,
            storage_path: path,
            file_name: f.name.slice(0, 200),
            content_type: f.type || null,
            size_bytes: f.size,
          })),
        );
        if (fErr) throw new Error(`Files not attached: ${fErr.message}`);
      }
      setText("");
      setPicked([]);
      await onSent();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Message not sent.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="border-line border-t bg-white p-3">
      {picked.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-1.5">
          {picked.map((f, i) => (
            <li key={`${f.name}-${i}`} className="inline-flex max-w-full items-center gap-1 rounded-full bg-blue-50 py-1 pr-1 pl-3 text-xs text-blue-800 ring-1 ring-blue-200">
              <span className="truncate">{f.name}</span>
              <span className="text-blue-500">({sizeText(f.size)})</span>
              <button type="button" onClick={() => setPicked(picked.filter((_, j) => j !== i))} className="rounded-full p-0.5 hover:bg-blue-100">
                <X className="size-3.5" aria-hidden="true" />
                <span className="sr-only">Remove {f.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <p role="alert" className="mb-2 text-xs text-red-600">{error}</p>}
      <div className="flex items-end gap-2">
        <label className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-blue-700" title="Attach documents, images or videos">
          <Paperclip className="size-5" aria-hidden="true" />
          <span className="sr-only">Attach files</span>
          <input type="file" multiple accept={ACCEPT_ATTR} onChange={pick} className="sr-only" />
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
          maxLength={10000}
          placeholder="Type a message… (Enter to send)"
          aria-label="Message"
          data-gramm="false"
          data-lt-active="false"
          className="border-line focus:border-brand-600 focus:ring-brand-100 max-h-40 min-h-11 flex-1 resize-y rounded-xl border bg-slate-50 px-3.5 py-2.5 text-sm focus:bg-white focus:ring-2 focus:outline-none"
        />
        <button
          type="button"
          onClick={() => void send()}
          disabled={busy || (!text.trim() && !picked.length)}
          className="from-brand-600 flex size-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br to-indigo-600 text-white shadow-md disabled:opacity-40"
        >
          {busy ? <Loader2 className="size-5 animate-spin" aria-hidden="true" /> : <SendHorizontal className="size-5" aria-hidden="true" />}
          <span className="sr-only">Send</span>
        </button>
      </div>
    </div>
  );
}

/* --------------------------------------------------------------------------- */
function PersonList({
  people,
  selected,
  onToggle,
  onPick,
}: {
  people: DirectoryPerson[];
  selected?: Set<string>;
  onToggle?: (id: string) => void;
  onPick?: (id: string) => void;
}) {
  const [q, setQ] = useState("");
  const shown = people.filter((p) => `${p.full_name} ${p.email ?? ""}`.toLowerCase().includes(q.toLowerCase()));
  const roleLabel = (p: DirectoryPerson) =>
    p.role === "admin" ? "Admin" : p.role === "agent" ? `Customer Service${p.support_level ? ` · ${p.support_level}` : ""}` : "Requester";
  return (
    <div>
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search people"
        aria-label="Search people"
        className="border-line mb-2 h-9 w-full rounded-xl border px-3 text-sm focus:outline-2 focus:outline-blue-500"
      />
      <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-xl ring-1 ring-slate-200">
        {shown.length === 0 && <li className="text-muted p-4 text-center text-sm">Nobody found.</li>}
        {shown.map((p) => {
          const inner = (
            <>
              <Avatar name={p.full_name} avatar={(p.avatar as AvatarStyle) ?? "initials"} className="size-8 text-xs" />
              <span className="min-w-0 flex-1">
                <span className="text-ink block truncate text-sm font-medium">{p.full_name}</span>
                <span className="text-muted block truncate text-xs">{roleLabel(p)}{p.email ? ` · ${p.email}` : ""}</span>
              </span>
            </>
          );
          return (
            <li key={p.id}>
              {onToggle ? (
                <label className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-slate-50">
                  <input type="checkbox" checked={selected?.has(p.id) ?? false} onChange={() => onToggle(p.id)} className="accent-brand-600 size-4" />
                  {inner}
                </label>
              ) : (
                <button type="button" onClick={() => onPick?.(p.id)} className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-slate-50">
                  {inner}
                  <span className="text-brand-600 text-xs font-semibold">Chat</span>
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />
      <div className="bg-surface relative max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-2xl shadow-2xl sm:rounded-2xl">
        <div className="bg-hero flex items-center justify-between rounded-t-2xl px-5 py-4 text-white">
          <h2 className="text-lg font-bold">{title}</h2>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-blue-100 hover:bg-white/15 hover:text-white">
            <X className="size-5" aria-hidden="true" />
            <span className="sr-only">Close</span>
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

function NewChatDialog({
  me,
  directory,
  onClose,
  onOpen,
}: {
  me: Me;
  directory: DirectoryPerson[];
  onClose: () => void;
  onOpen: (id: string) => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [tab, setTab] = useState<"person" | "group">("person");
  const [name, setName] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const direct = async (id: string) => {
    setBusy(true);
    const { data, error: e } = await supabase.rpc("start_direct_chat", { p_user: id });
    setBusy(false);
    if (e || !data) return setError(e?.message ?? "Could not start the chat.");
    onOpen(data);
  };
  const group = async () => {
    setBusy(true);
    const { data, error: e } = await supabase.rpc("create_team_group", { p_name: name, p_members: [...sel] });
    setBusy(false);
    if (e || !data) return setError(e?.message ?? "Could not create the group.");
    onOpen(data);
  };

  return (
    <Modal title="New chat" onClose={onClose}>
      {me.staff && (
        <div className="mb-4 inline-flex rounded-xl bg-slate-100 p-1 text-sm">
          {(["person", "group"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={cn("rounded-lg px-3 py-1.5 font-medium", tab === t ? "text-ink bg-white shadow-sm" : "text-muted")}
            >
              {t === "person" ? "Message a person" : "Create a group"}
            </button>
          ))}
        </div>
      )}
      {tab === "person" ? (
        <PersonList people={directory} onPick={(id) => void direct(id)} />
      ) : (
        <div className="space-y-3">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={80}
            placeholder="Group name, e.g. CS Team"
            aria-label="Group name"
            className="border-line h-10 w-full rounded-xl border px-3 text-sm focus:outline-2 focus:outline-blue-500"
          />
          <PersonList
            people={directory}
            selected={sel}
            onToggle={(id) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; })}
          />
          <button
            type="button"
            disabled={busy || !name.trim()}
            onClick={() => void group()}
            className="from-brand-600 h-10 w-full rounded-xl bg-gradient-to-r to-indigo-600 text-sm font-semibold text-white shadow-md disabled:opacity-50"
          >
            {busy ? "Creating…" : `Create group${sel.size ? ` with ${sel.size} ${sel.size === 1 ? "person" : "people"}` : ""}`}
          </button>
        </div>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
    </Modal>
  );
}

function AddPeopleDialog({
  conv,
  directory,
  onClose,
  onDone,
}: {
  conv: string;
  directory: DirectoryPerson[];
  onClose: () => void;
  onDone: () => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Modal title="Add people" onClose={onClose}>
      <PersonList
        people={directory}
        selected={sel}
        onToggle={(id) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; })}
      />
      {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
      <button
        type="button"
        disabled={busy || sel.size === 0}
        onClick={async () => {
          setBusy(true);
          const { error: e } = await supabase.rpc("add_team_group_members", { p_conv: conv, p_members: [...sel] });
          setBusy(false);
          if (e) return setError(e.message);
          onDone();
        }}
        className="from-brand-600 mt-3 h-10 w-full rounded-xl bg-gradient-to-r to-indigo-600 text-sm font-semibold text-white shadow-md disabled:opacity-50"
      >
        {busy ? "Adding…" : `Add ${sel.size || ""} ${sel.size === 1 ? "person" : "people"}`}
      </button>
    </Modal>
  );
}
