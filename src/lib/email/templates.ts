import "server-only";
import { PRIORITY_LABELS, STATUS_LABELS } from "@/lib/labels";
import { formatDuration } from "@/lib/target-time";
import type { TicketStatus, TicketViewRow } from "@/types/database";

export type EmailEvent =
  | "acknowledgement"
  | "ticket_created"
  | "assigned"
  | "status_changed"
  | "resolved"
  | "public_reply"
  | "client_reply"
  | "due_soon"
  | "overdue"
  | "watcher_added"
  | "escalated";

export type TemplateInput = {
  event: EmailEvent;
  ticket: TicketViewRow;
  /** true for external contacts and requesters; false for staff. */
  toClient: boolean;
  /** Contacts can't sign in, so they get no link. */
  canSignIn: boolean;
  recipientName: string;
  appUrl: string;
  timeZone: string;
  payload: {
    old_status?: string;
    new_status?: string;
    on_create?: boolean;
    /** recipient is a CC watcher */
    watcher?: boolean;
    /** escalation (011) */
    old_level?: string;
    new_level?: string;
    team?: string;
    note?: string;
    by?: string;
  };
  comment?: { body: string; authorName: string } | null;
};

export type RenderedEmail = { subject: string; html: string; text: string };

const esc = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

function formatWhen(iso: string, timeZone: string) {
  return `${new Date(iso).toLocaleString("en-GB", {
    timeZone,
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })} (${timeZone})`;
}

function requesterOf(t: TicketViewRow) {
  return t.contact_name || t.contact_email || t.reporter_name || "Unknown";
}

function excerpt(text: string, max = 600) {
  const t = text.trim();
  return t.length > max ? `${t.slice(0, max).trimEnd()}…` : t;
}

/** Minimal, widely compatible HTML layout with the MyTaskSpot text logo. */
function layout(opts: {
  preheader: string;
  heading: string;
  paragraphs: string[];
  quote?: string;
  details?: [string, string][];
  button?: { href: string; label: string };
  footer: string;
}) {
  const details = opts.details?.length
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:16px 0;border-collapse:collapse;font-size:14px">${opts.details
        .map(
          ([k, v]) =>
            `<tr><td style="padding:4px 16px 4px 0;color:#64748b;white-space:nowrap">${esc(k)}</td><td style="padding:4px 0;color:#0f172a">${esc(v)}</td></tr>`,
        )
        .join("")}</table>`
    : "";
  const quote = opts.quote
    ? `<div style="margin:16px 0;padding:12px 16px;border-left:3px solid #2563eb;background:#f8fafc;color:#0f172a;font-size:14px;white-space:pre-wrap">${esc(opts.quote)}</div>`
    : "";
  const button = opts.button
    ? `<p style="margin:24px 0"><a href="${esc(opts.button.href)}" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:600;font-size:14px">${esc(opts.button.label)}</a></p>`
    : "";

  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>
<body style="margin:0;padding:0;background:#f8fafc;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
<span style="display:none;max-height:0;overflow:hidden">${esc(opts.preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px">
<tr><td style="padding:20px 24px;border-bottom:1px solid #e2e8f0;font-size:18px;font-weight:700"><span style="color:#2563eb;font-weight:600">My</span><span style="color:#0f172a;font-weight:800">Task</span><span style="color:#7c3aed;font-weight:800">Spot</span></td></tr>
<tr><td style="padding:24px;color:#0f172a;font-size:15px;line-height:1.55">
<h1 style="margin:0 0 12px;font-size:18px">${esc(opts.heading)}</h1>
${opts.paragraphs.map((p) => `<p style="margin:0 0 12px">${esc(p)}</p>`).join("")}
${quote}${details}${button}
</td></tr>
<tr><td style="padding:16px 24px;border-top:1px solid #e2e8f0;color:#64748b;font-size:12px">${esc(opts.footer)}</td></tr>
</table></td></tr></table></body></html>`;
}

function toText(
  heading: string,
  paragraphs: string[],
  quote?: string,
  details?: [string, string][],
  link?: string,
  footer?: string,
) {
  return [
    heading,
    "",
    ...paragraphs.flatMap((p) => [p, ""]),
    ...(quote ? [quote.replace(/^/gm, "> "), ""] : []),
    ...(details ?? []).map(([k, v]) => `${k}: ${v}`),
    ...(details?.length ? [""] : []),
    ...(link ? [link, ""] : []),
    ...(footer ? ["--", footer] : []),
  ].join("\n");
}

export function renderEmail(input: TemplateInput): RenderedEmail {
  const {
    event,
    ticket: t,
    toClient,
    canSignIn,
    appUrl,
    timeZone,
    payload,
    comment,
  } = input;
  const key = t.ticket_key;
  const link = `${appUrl}/tickets/${key}`;
  const firstName = input.recipientName.split(/\s+/)[0] || "there";
  const tag = `[${key}]`;

  const staffDetails: [string, string][] = [
    ["Ticket", key],
    ["Priority", `${t.priority} · ${PRIORITY_LABELS[t.priority]}`],
    ["Status", STATUS_LABELS[t.status]],
    ["Requester", requesterOf(t)],
    ["Assignee", t.assignee_name ?? "Unassigned"],
    ["Target", formatWhen(t.target_at, timeZone)],
  ];

  const clientFooter = canSignIn
    ? `You're receiving this because you raised ${key}. Reply to this email to add a comment.`
    : `Reply to this email to add information to ${key}. Please keep ${tag} in the subject.`;
  const staffFooter = `You can change which emails you get on your profile page: ${appUrl}/profile`;

  let subject: string;
  let heading: string;
  let paragraphs: string[] = [];
  let quote: string | undefined;
  let details: [string, string][] | undefined;
  let button: { href: string; label: string } | undefined = {
    href: link,
    label: `Open ${key}`,
  };

  switch (event) {
    case "watcher_added":
      subject = `${tag} You've been copied: ${t.title}`;
      heading = `You've been copied on ${key}`;
      paragraphs = [
        `Hello,`,
        `${requesterOf(t)} added you to this ticket so you can follow its progress. You'll get an email when the status changes, when our team replies and when it's resolved.`,
      ];
      quote = t.description ? excerpt(t.description) : undefined;
      details = [
        ["Reference", key],
        ["Subject", t.title],
        ["Priority", `${t.priority} · ${PRIORITY_LABELS[t.priority]}`],
        ["Status", STATUS_LABELS[t.status]],
      ];
      break;

    case "escalated": {
      const up = (payload.new_level ?? "") > (payload.old_level ?? "");
      subject = `${up ? "Escalated" : "Moved back"} to ${payload.new_level ?? t.support_level}: ${tag} ${t.title}`;
      heading = `${key} is now in ${payload.new_level ?? t.support_level}${payload.team ? ` · ${payload.team}` : ""}`;
      paragraphs = [
        `${payload.by || "A team member"} ${up ? "escalated" : "moved"} this ticket from ${payload.old_level ?? "?"} to ${payload.new_level ?? "?"}.`,
        t.assignee_name
          ? `It is assigned to ${t.assignee_name}.`
          : "It is not assigned to anyone yet. Please pick it up.",
        "Handover note:",
      ];
      quote = payload.note ? excerpt(payload.note, 2000) : "(no note)";
      details = staffDetails;
      break;
    }

    case "acknowledgement":
      subject = `${tag} ${t.title}`;
      heading = "We've received your request";
      paragraphs = [
        `Hi ${firstName},`,
        `Thanks for getting in touch. We've logged your request as ${key} with ${PRIORITY_LABELS[t.priority].toLowerCase()} priority, and our team will be in touch soon.`,
      ];
      details = [
        ["Reference", key],
        ["Subject", t.title],
      ];
      break;

    case "ticket_created":
      subject = `New ticket ${tag} ${t.title}`;
      heading = `New ${t.priority} ticket: ${t.title}`;
      paragraphs = [
        `${requesterOf(t)} raised a new ticket${t.source === "email" ? " by email" : t.source === "recurring" ? " (scheduled task)" : t.source === "chat" ? " in live chat" : ""}.`,
      ];
      quote = t.description ? excerpt(t.description) : undefined;
      details = staffDetails;
      break;

    case "assigned":
      subject = `Assigned to you: ${tag} ${t.title}`;
      heading = `${key} is assigned to you`;
      paragraphs = [
        `${t.title}`,
        `Target: ${formatWhen(t.target_at, timeZone)}.`,
      ];
      quote =
        payload.on_create && t.description ? excerpt(t.description) : undefined;
      details = staffDetails;
      break;

    case "status_changed": {
      const to =
        STATUS_LABELS[(payload.new_status ?? t.status) as TicketStatus] ??
        t.status;
      subject = `${tag} Status: ${to}`;
      heading = `${key} is now ${to}`;
      paragraphs = toClient
        ? [
            `Hi ${firstName},`,
            to === "On Hold"
              ? `Your request "${t.title}" is on hold while we wait for more information or a third party.`
              : `There's an update on your request "${t.title}".`,
          ]
        : [`${t.title}`];
      details = toClient
        ? [
            ["Reference", key],
            ["Status", to],
          ]
        : staffDetails;
      break;
    }

    case "resolved":
      subject = `${tag} Resolved: ${t.title}`;
      heading = toClient
        ? "Your request has been resolved"
        : `${key} was resolved`;
      paragraphs = toClient
        ? [
            `Hi ${firstName},`,
            `We've marked ${key} "${t.title}" as resolved.`,
            "If the problem isn't fixed, just reply to this email and we'll reopen it.",
          ]
        : [`${t.title}`];
      quote = comment?.body ? excerpt(comment.body, 2000) : undefined;
      details = toClient ? undefined : staffDetails;
      break;

    case "public_reply":
      subject = `Re: ${tag} ${t.title}`;
      heading = `${comment?.authorName ?? "Our team"} replied`;
      paragraphs = toClient ? [`Hi ${firstName},`] : [];
      quote = comment?.body ?? "";
      break;

    case "client_reply":
      subject = `${tag} New reply from ${comment?.authorName ?? requesterOf(t)}`;
      heading = `${comment?.authorName ?? "The requester"} replied on ${key}`;
      paragraphs = [`${t.title}`];
      quote = comment?.body ? excerpt(comment.body, 2000) : undefined;
      details = staffDetails;
      break;

    case "due_soon":
      subject = `Due soon: ${tag} ${t.title}`;
      heading = `${key} is due in ${formatDuration(Date.parse(t.target_at) - Date.now())}`;
      paragraphs = [`${t.title}`];
      details = staffDetails;
      break;

    case "overdue":
      subject = `Overdue: ${tag} ${t.title}`;
      heading = `${key} is overdue`;
      paragraphs = [
        `${t.title}`,
        `It passed its target time of ${formatWhen(t.target_at, timeZone)}.`,
      ];
      details = staffDetails;
      break;
  }

  if (!canSignIn) button = undefined;
  const footer = toClient ? clientFooter : staffFooter;

  return {
    subject: subject.slice(0, 250),
    html: layout({
      preheader: heading,
      heading,
      paragraphs,
      quote,
      details,
      button,
      footer,
    }),
    text: toText(heading, paragraphs, quote, details, button?.href, footer),
  };
}
