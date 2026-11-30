import "server-only";
import { Resend } from "resend";

/** Extract the bare address from "Name <addr@x.com>" or "addr@x.com". */
export function bareAddress(value: string | null | undefined): string {
  if (!value) return "";
  const m = value.match(/<([^>]+)>/);
  return (m ? m[1] : value).trim().toLowerCase();
}

/** Extract the display name from "Name <addr@x.com>" (or ""). */
export function displayName(value: string | null | undefined): string {
  if (!value) return "";
  const m = value.match(/^\s*"?([^"<]*?)"?\s*</);
  return m ? m[1].trim() : "";
}

export type EmailConfig = {
  apiKey: string | null;
  webhookSecret: string | null;
  from: string | null;
  supportAddress: string | null;
  cronSecret: string | null;
  timeZone: string;
};

export function emailConfig(): EmailConfig {
  return {
    apiKey: process.env.RESEND_API_KEY || null,
    webhookSecret: process.env.RESEND_WEBHOOK_SECRET || null,
    from: process.env.EMAIL_FROM || null,
    supportAddress: process.env.SUPPORT_INBOUND_ADDRESS || null,
    cronSecret: process.env.CRON_SECRET || null,
    timeZone: process.env.APP_TIMEZONE || "UTC",
  };
}

let client: Resend | null = null;
export function getResend(): Resend {
  const { apiKey } = emailConfig();
  if (!apiKey) throw new Error("RESEND_API_KEY is not set.");
  client ??= new Resend(apiKey);
  return client;
}

/** Our own addresses - mail from these is never turned into tickets (loop protection). */
export function ownAddresses(): string[] {
  const c = emailConfig();
  return [bareAddress(c.from), bareAddress(c.supportAddress)].filter(Boolean);
}
