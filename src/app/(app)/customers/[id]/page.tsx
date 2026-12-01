import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  CalendarClock,
  CreditCard,
  Building2,
  Mail,
  MessageCircle,
  Phone,
  Plus,
  StickyNote,
  Ticket,
  TicketCheck,
  UserRound,
} from "lucide-react";
import { updateCustomer } from "@/actions/customers";
import { isStaff, requireUser } from "@/lib/auth";
import {
  getCustomer,
  getCustomerNotes,
  getCustomerTags,
  getCustomerTickets,
} from "@/lib/data/customers";
import { Alert } from "@/components/ui/alert";
import { LinkButton } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { LocalTime } from "@/components/ui/local-time";
import { Avatar } from "@/components/layout/user-menu";
import { LevelBadge, PriorityBadge, SourceBadge, StatusBadge } from "@/components/tickets/badges";
import { CustomerForm } from "@/components/customers/customer-form";
import {
  BlockToggle,
  DeleteNoteButton,
  NoteForm,
  TagEditor,
} from "@/components/customers/customer-widgets";

export const metadata: Metadata = { title: "Customer" };

export default async function CustomerPage({ params, searchParams }: PageProps<"/customers/[id]">) {
  const user = await requireUser();
  if (!isStaff(user.role)) redirect("/dashboard?denied=1");
  const { id } = await params;
  const sp = await searchParams;
  const c = await getCustomer(id);
  if (!c) notFound();

  const [tickets, notes, tagList] = await Promise.all([
    getCustomerTickets(c),
    getCustomerNotes(c.id),
    getCustomerTags(),
  ]);
  const resolved = tickets.filter((t) => t.status === "resolved" || t.status === "closed").length;

  // One timeline: tickets + notes, newest first
  const timeline = [
    ...tickets.map((t) => ({ kind: "ticket" as const, at: t.created_at, t })),
    ...notes.map((n) => ({ kind: "note" as const, at: n.created_at, n })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  const name = c.name || c.email.split("@")[0];

  return (
    <>
      {sp.created && <Alert tone="success" className="mb-4">Customer added.</Alert>}

      {/* Header */}
      <section className="bg-hero relative mb-6 overflow-hidden rounded-3xl px-6 py-6 text-white shadow-xl shadow-indigo-500/20">
        <div aria-hidden="true" className="absolute -top-20 -right-10 size-64 rounded-full bg-fuchsia-500/30 blur-3xl" />
        <div className="relative flex flex-wrap items-center gap-5">
          <Avatar name={name} className="size-16 text-xl" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold tracking-wide text-blue-100 uppercase">Customer</p>
            <h1 className="truncate text-2xl font-bold sm:text-3xl">
              {name}
              {c.is_blocked && (
                <span className="ml-3 rounded-full bg-red-500 px-2.5 py-0.5 align-middle text-xs font-bold">Blocked</span>
              )}
            </h1>
            <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-blue-100">
              <span className="inline-flex items-center gap-1.5"><Mail className="size-4" aria-hidden="true" />{c.email}</span>
              {c.phone && <span className="inline-flex items-center gap-1.5"><Phone className="size-4" aria-hidden="true" />{c.phone}</span>}
              {c.loyalty_card && <span className="inline-flex items-center gap-1.5"><CreditCard className="size-4" aria-hidden="true" />{c.loyalty_card}</span>}
              {c.company && <span className="inline-flex items-center gap-1.5"><Building2 className="size-4" aria-hidden="true" />{c.company}</span>}
              {c.account_id && <span className="inline-flex items-center gap-1.5"><UserRound className="size-4" aria-hidden="true" />Has a login</span>}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <LinkButton href={`/tickets/new?customer=${c.id}`} className="bg-white from-white to-white text-blue-700 shadow-md hover:bg-blue-50">
              <Plus className="size-4" aria-hidden="true" /> New ticket
            </LinkButton>
            {user.role === "admin" && <BlockToggle id={c.id} blocked={c.is_blocked} />}
          </div>
        </div>
      </section>

      {/* Numbers */}
      <section className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "Tickets", value: c.ticket_count, icon: Ticket, tone: "from-sky-500 to-blue-600" },
          { label: "Open now", value: c.open_count, icon: CalendarClock, tone: "from-amber-400 to-orange-500" },
          { label: "Resolved", value: resolved, icon: TicketCheck, tone: "from-emerald-500 to-teal-600" },
          { label: "Live chats", value: c.chat_count, icon: MessageCircle, tone: "from-violet-500 to-fuchsia-600" },
        ].map(({ label, value, icon: Icon, tone }) => (
          <div key={label} className={`relative overflow-hidden rounded-2xl bg-gradient-to-br ${tone} p-4 text-white shadow-lg`}>
            <Icon className="absolute -right-3 -bottom-3 size-16 text-white/15" aria-hidden="true" />
            <p className="text-sm font-semibold text-white/90">{label}</p>
            <p className="text-3xl font-bold tabular-nums">{value}</p>
          </div>
        ))}
      </section>

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        {/* Timeline */}
        <Card>
          <CardHeader
            title="History"
            description={`Tickets, chats and notes · customer since ${new Date(c.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`}
          />
          <CardBody>
            {timeline.length === 0 ? (
              <p className="text-muted py-8 text-center text-sm">No tickets or notes yet.</p>
            ) : (
              <ol className="relative space-y-4 border-l-2 border-slate-100 pl-6">
                {timeline.map((e) =>
                  e.kind === "ticket" ? (
                    <li key={`t-${e.t.id}`} className="relative">
                      <span className={`absolute top-3 -left-[33px] flex size-4 rounded-full ring-4 ring-white ${e.t.source === "chat" ? "bg-emerald-500" : "bg-blue-500"}`} />
                      <Link href={`/tickets/${e.t.ticket_key}`} className="block rounded-xl p-3 ring-1 ring-slate-200 transition hover:bg-blue-50/50 hover:ring-blue-200">
                        <span className="flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="text-muted font-mono">{e.t.ticket_key}</span>
                          <PriorityBadge priority={e.t.priority} />
                          <StatusBadge status={e.t.status} />
                          <SourceBadge source={e.t.source} />
                          <LevelBadge level={e.t.support_level} />
                        </span>
                        <span className="text-ink mt-1 block font-semibold">{e.t.title}</span>
                        <span className="text-muted mt-0.5 block text-xs">
                          <LocalTime iso={e.t.created_at} /> · Owner: {e.t.assignee_name ?? "Unassigned"}
                        </span>
                      </Link>
                    </li>
                  ) : (
                    <li key={`n-${e.n.id}`} className="relative">
                      <span className="absolute top-3 -left-[33px] flex size-4 rounded-full bg-amber-400 ring-4 ring-white" />
                      <div className="rounded-xl bg-amber-50/70 p-3 ring-1 ring-amber-200">
                        <span className="flex items-center justify-between gap-2 text-xs text-amber-800">
                          <span className="inline-flex items-center gap-1 font-semibold">
                            <StickyNote className="size-3.5" aria-hidden="true" /> Note by {e.n.authorName}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <LocalTime iso={e.n.created_at} format="relative" />
                            <DeleteNoteButton customerId={c.id} noteId={e.n.id} />
                          </span>
                        </span>
                        <p className="text-ink mt-1 text-sm whitespace-pre-wrap">{e.n.body}</p>
                      </div>
                    </li>
                  ),
                )}
              </ol>
            )}
          </CardBody>
        </Card>

        <aside className="space-y-6">
          <Card>
            <CardHeader title="Tags" description="Group customers, e.g. VIP or Carpark user." />
            <CardBody>
              <TagEditor id={c.id} tags={c.tags} suggestions={tagList.map((t) => t.tag)} />
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Add a note" description="Visible to staff only." />
            <CardBody>
              <NoteForm id={c.id} />
            </CardBody>
          </Card>
          <Card>
            <details>
              <summary className="text-ink cursor-pointer list-none px-5 py-4 font-semibold select-none [&::-webkit-details-marker]:hidden">
                Edit details
              </summary>
              <div className="border-line border-t px-5 py-4">
                <CustomerForm action={updateCustomer.bind(null, c.id)} customer={c} submitLabel="Save changes" />
              </div>
            </details>
          </Card>
        </aside>
      </div>
    </>
  );
}
