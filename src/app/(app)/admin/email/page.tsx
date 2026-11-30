import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, XCircle } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { emailConfig } from "@/lib/email/config";
import { publicEnv } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { Card, CardBody, CardHeader, PageHeader } from "@/components/ui/card";
import { LocalTime } from "@/components/ui/local-time";
import {
  BlockSenderButton,
  OutboxRowActions,
  SendNowButton,
} from "@/components/admin/email-actions";

export const metadata: Metadata = { title: "Email log" };

const STATUS_STYLE: Record<string, string> = {
  pending: "bg-warning-50 text-warning-700",
  sending: "bg-brand-50 text-brand-700",
  sent: "bg-green-50 text-green-700",
  processed: "bg-green-50 text-green-700",
  failed: "bg-danger-50 text-danger-700",
  cancelled: "bg-slate-100 text-slate-500",
  ignored: "bg-slate-100 text-slate-600",
  received: "bg-brand-50 text-brand-700",
};

const EVENT_LABEL: Record<string, string> = {
  acknowledgement: "Acknowledgement",
  ticket_created: "New ticket",
  assigned: "Assigned",
  status_changed: "Status change",
  resolved: "Resolved",
  public_reply: "Reply to client",
  client_reply: "Client replied",
  due_soon: "Due soon",
  overdue: "Overdue",
  watcher_added: "CC added",
  escalated: "Escalated",
};

function Pill({ status }: { status: string }) {
  return (
    <span
      className={cn(
        "rounded-md px-2 py-0.5 text-xs font-medium capitalize",
        STATUS_STYLE[status] ?? "bg-page",
      )}
    >
      {status}
    </span>
  );
}

function ConfigRow({
  ok,
  label,
  hint,
}: {
  ok: boolean;
  label: string;
  hint?: string;
}) {
  const Icon = ok ? CheckCircle2 : XCircle;
  return (
    <li className="flex items-start gap-2 text-sm">
      <Icon
        className={cn(
          "mt-0.5 size-4 shrink-0",
          ok ? "text-green-600" : "text-danger-600",
        )}
        aria-hidden="true"
      />
      <span>
        <span className="text-ink">{label}</span>
        {hint && <span className="text-muted block text-xs">{hint}</span>}
      </span>
    </li>
  );
}

export default async function EmailLogPage({
  searchParams,
}: PageProps<"/admin/email">) {
  await requireAdmin();
  const sp = await searchParams;
  const tab = sp.tab === "inbound" ? "inbound" : "outbox";
  const cfg = emailConfig();
  const supabase = await createClient();

  const [outbox, inbound, counts] = await Promise.all([
    tab === "outbox"
      ? supabase
          .from("email_outbox")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(100)
      : Promise.resolve({ data: null }),
    tab === "inbound"
      ? supabase
          .from("inbound_emails")
          .select(
            "id, received_at, from_email, from_name, subject, status, ticket_id, error",
          )
          .order("received_at", { ascending: false })
          .limit(100)
      : Promise.resolve({ data: null }),
    Promise.all(
      (["pending", "failed"] as const).map((s) =>
        supabase
          .from("email_outbox")
          .select("id", { count: "exact", head: true })
          .eq("status", s),
      ),
    ),
  ]);
  const [pendingCount, failedCount] = counts.map((c) => c.count ?? 0);

  // Ticket keys + blocked senders for display
  const ticketIds = [
    ...new Set(
      [...(outbox.data ?? []), ...(inbound.data ?? [])]
        .map((r) => r.ticket_id)
        .filter((v): v is string => Boolean(v)),
    ),
  ];
  const { data: keys } = ticketIds.length
    ? await supabase
        .from("tickets")
        .select("id, ticket_key")
        .in("id", ticketIds)
    : { data: [] as { id: string; ticket_key: string }[] };
  const keyOf = new Map((keys ?? []).map((k) => [k.id, k.ticket_key]));
  const senders = [...new Set((inbound.data ?? []).map((r) => r.from_email))];
  const { data: blockedRows } = senders.length
    ? await supabase
        .from("contacts")
        .select("email, is_blocked")
        .in("email", senders)
    : { data: [] as { email: string; is_blocked: boolean }[] };
  const blocked = new Map(
    (blockedRows ?? []).map((c) => [c.email.toLowerCase(), c.is_blocked]),
  );

  const webhookUrl = `${publicEnv.appUrl}/api/webhooks/resend-inbound`;

  return (
    <>
      <PageHeader
        title="Email log"
        description={`${pendingCount} waiting to send · ${failedCount} failed`}
        actions={<SendNowButton />}
      />

      <Card className="mb-6">
        <CardHeader
          title="Email setup"
          description="Values come from environment variables (see SETUP.md, step 8)."
        />
        <CardBody>
          <ul className="grid gap-3 sm:grid-cols-2">
            <ConfigRow
              ok={Boolean(cfg.apiKey)}
              label="RESEND_API_KEY"
              hint="Needed to send and receive."
            />
            <ConfigRow
              ok={Boolean(cfg.from)}
              label={`EMAIL_FROM ${cfg.from ? `= ${cfg.from}` : ""}`}
              hint="Must be on a domain verified in Resend."
            />
            <ConfigRow
              ok={Boolean(cfg.supportAddress)}
              label={`SUPPORT_INBOUND_ADDRESS ${cfg.supportAddress ? `= ${cfg.supportAddress}` : ""}`}
              hint="Replies from clients go here (Reply-To)."
            />
            <ConfigRow
              ok={Boolean(cfg.webhookSecret)}
              label="RESEND_WEBHOOK_SECRET"
              hint={`Webhook URL: ${webhookUrl}`}
            />
            <ConfigRow
              ok={Boolean(cfg.cronSecret && cfg.cronSecret.length >= 16)}
              label="CRON_SECRET (16+ characters)"
              hint="Also stored in Supabase Vault for automatic sending."
            />
            <ConfigRow
              ok={true}
              label={`Time zone in emails: ${cfg.timeZone}`}
              hint="Set APP_TIMEZONE to change (e.g. Asia/Singapore)."
            />
          </ul>
        </CardBody>
      </Card>

      <div
        role="tablist"
        className="border-line bg-surface mb-4 inline-flex rounded-lg border p-1 text-sm"
      >
        {(["outbox", "inbound"] as const).map((t) => (
          <Link
            key={t}
            role="tab"
            aria-selected={tab === t}
            href={t === "outbox" ? "/admin/email" : "/admin/email?tab=inbound"}
            className={cn(
              "rounded-md px-4 py-1.5 font-medium",
              tab === t
                ? "bg-brand-50 text-brand-700"
                : "text-muted hover:text-ink",
            )}
          >
            {t === "outbox" ? "Sent (outbox)" : "Received (inbound)"}
          </Link>
        ))}
      </div>

      <div className="border-line bg-surface overflow-x-auto rounded-xl border shadow-sm">
        {tab === "outbox" ? (
          <table className="w-full min-w-[820px] text-sm">
            <thead className="border-line bg-page text-muted border-b text-left text-xs font-semibold tracking-wide uppercase">
              <tr>
                <th className="px-4 py-3">Queued</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">To</th>
                <th className="px-4 py-3">Ticket</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Details</th>
              </tr>
            </thead>
            <tbody className="divide-line divide-y">
              {(outbox.data ?? []).map((r) => (
                <tr key={r.id} className="align-top">
                  <td className="text-muted px-4 py-3 whitespace-nowrap">
                    <LocalTime iso={r.created_at} />
                  </td>
                  <td className="px-4 py-3">
                    {EVENT_LABEL[r.event] ?? r.event}
                  </td>
                  <td className="px-4 py-3 break-all">{r.recipient_email}</td>
                  <td className="px-4 py-3 font-mono text-xs">
                    {r.ticket_id && keyOf.get(r.ticket_id) ? (
                      <Link
                        href={`/tickets/${keyOf.get(r.ticket_id)}`}
                        className="text-brand-600 hover:text-brand-700"
                      >
                        {keyOf.get(r.ticket_id)}
                      </Link>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <Pill status={r.status} />
                    {r.attempts > 0 && r.status !== "sent" && (
                      <span className="text-muted mt-1 block text-xs">
                        {r.attempts} attempt(s)
                      </span>
                    )}
                  </td>
                  <td className="text-muted max-w-xs px-4 py-3 text-xs">
                    {r.sent_at && (
                      <span className="block">
                        Sent <LocalTime iso={r.sent_at} format="relative" />
                      </span>
                    )}
                    {r.last_error && (
                      <span className="text-danger-600 block">
                        {r.last_error}
                      </span>
                    )}
                    <OutboxRowActions id={r.id} status={r.status} />
                  </td>
                </tr>
              ))}
              {(outbox.data ?? []).length === 0 && (
                <tr>
                  <td colSpan={6} className="text-muted px-4 py-10 text-center">
                    No emails yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        ) : (
          <table className="w-full min-w-[820px] text-sm">
            <thead className="border-line bg-page text-muted border-b text-left text-xs font-semibold tracking-wide uppercase">
              <tr>
                <th className="px-4 py-3">Received</th>
                <th className="px-4 py-3">From</th>
                <th className="px-4 py-3">Subject</th>
                <th className="px-4 py-3">Result</th>
                <th className="px-4 py-3">Ticket</th>
              </tr>
            </thead>
            <tbody className="divide-line divide-y">
              {(inbound.data ?? []).map((r) => (
                <tr key={r.id} className="align-top">
                  <td className="text-muted px-4 py-3 whitespace-nowrap">
                    <LocalTime iso={r.received_at} />
                  </td>
                  <td className="px-4 py-3">
                    <span className="text-ink block">
                      {r.from_name || r.from_email}
                    </span>
                    {r.from_name && (
                      <span className="text-muted block text-xs break-all">
                        {r.from_email}
                      </span>
                    )}
                    <BlockSenderButton
                      email={r.from_email}
                      blocked={blocked.get(r.from_email.toLowerCase()) ?? false}
                    />
                  </td>
                  <td className="max-w-xs px-4 py-3 break-words">
                    {r.subject || (
                      <span className="text-muted">(no subject)</span>
                    )}
                  </td>
                  <td className="max-w-xs px-4 py-3">
                    <Pill status={r.status} />
                    {r.error && (
                      <span className="text-muted mt-1 block text-xs">
                        {r.error}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">
                    {r.ticket_id && keyOf.get(r.ticket_id) ? (
                      <Link
                        href={`/tickets/${keyOf.get(r.ticket_id)}`}
                        className="text-brand-600 hover:text-brand-700"
                      >
                        {keyOf.get(r.ticket_id)}
                      </Link>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              ))}
              {(inbound.data ?? []).length === 0 && (
                <tr>
                  <td colSpan={5} className="text-muted px-4 py-10 text-center">
                    No emails received yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
