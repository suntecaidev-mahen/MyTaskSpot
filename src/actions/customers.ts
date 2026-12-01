"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { isStaff, requireAdmin, requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { friendlyError } from "@/lib/utils";
import type { ActionState } from "./types";

async function requireStaff() {
  const user = await requireUser();
  if (!isStaff(user.role)) redirect("/dashboard?denied=1");
  return user;
}

const opt = (max: number) =>
  z.string().trim().max(max).optional().transform((v) => (v ? v : null));

const customerSchema = z.object({
  name: z.string().trim().min(1, "Enter the customer's name.").max(200),
  email: z.email("Enter a valid email address.").max(254),
  phone: opt(40),
  loyalty_card: opt(40),
  company: opt(120),
});

function readCustomer(fd: FormData) {
  return customerSchema.safeParse({
    name: fd.get("name") ?? "",
    email: String(fd.get("email") ?? "").trim().toLowerCase(),
    phone: fd.get("phone") ?? "",
    loyalty_card: fd.get("loyalty_card") ?? "",
    company: fd.get("company") ?? "",
  });
}

const dupMessage = (msg: string) =>
  /contacts_email_lower_idx|duplicate key/i.test(msg)
    ? "A customer with this email already exists."
    : null;

export async function createCustomer(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireStaff();
  const parsed = readCustomer(fd);
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors };
  const tags = parseTags(String(fd.get("tags") ?? ""));
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("contacts")
    .insert({ ...parsed.data, tags })
    .select("id")
    .single();
  if (error) return { error: dupMessage(error.message) ?? friendlyError(error) };
  revalidatePath("/customers");
  redirect(`/customers/${data.id}?created=1`);
}

export async function updateCustomer(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireStaff();
  const parsed = readCustomer(fd);
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors };
  const supabase = await createClient();
  const { error } = await supabase.from("contacts").update(parsed.data).eq("id", id);
  if (error) return { error: dupMessage(error.message) ?? friendlyError(error) };
  revalidatePath(`/customers/${id}`);
  revalidatePath("/customers");
  return { success: "Customer saved." };
}

function parseTags(raw: string) {
  return raw
    .split(/[,;\n]/)
    .map((t) => t.trim().slice(0, 30))
    .filter(Boolean)
    .slice(0, 20);
}

export async function setCustomerTags(id: string, tags: string[]): Promise<ActionState> {
  await requireStaff();
  const supabase = await createClient();
  const { error } = await supabase
    .from("contacts")
    .update({ tags: tags.map((t) => t.trim().slice(0, 30)).filter(Boolean).slice(0, 20) })
    .eq("id", id);
  if (error) return { error: friendlyError(error) };
  revalidatePath(`/customers/${id}`);
  revalidatePath("/customers");
  return { success: "Tags saved." };
}

export async function addCustomerNote(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireStaff();
  const body = z.string().trim().min(1, "Write a note first.").max(5000).safeParse(fd.get("body"));
  if (!body.success) return { fieldErrors: { body: [body.error.issues[0].message] } };
  const supabase = await createClient();
  const { error } = await supabase
    .from("customer_notes")
    .insert({ contact_id: id, body: body.data, author_id: user.id } as { contact_id: string; body: string });
  if (error) return { error: friendlyError(error) };
  revalidatePath(`/customers/${id}`);
  return { success: "Note added." };
}

export async function deleteCustomerNote(customerId: string, noteId: string): Promise<ActionState> {
  await requireStaff();
  const supabase = await createClient();
  const { data, error } = await supabase.from("customer_notes").delete().eq("id", noteId).select("id");
  if (error) return { error: friendlyError(error) };
  if (!data?.length) return { error: "You can only delete your own notes." };
  revalidatePath(`/customers/${customerId}`);
  return { success: "Note deleted." };
}

export async function setCustomerBlocked(id: string, blocked: boolean): Promise<ActionState> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("contacts").update({ is_blocked: blocked }).eq("id", id);
  if (error) return { error: friendlyError(error) };
  revalidatePath(`/customers/${id}`);
  return { success: blocked ? "Customer blocked from email and chat." : "Customer unblocked." };
}

/* ---------------------------------------------------------------------------
 * Import from Excel (.xlsx) or CSV
 * ------------------------------------------------------------------------- */
export type ImportResult = ActionState & {
  result?: { added: number; updated: number; skipped: number; problems: { row: number; reason: string }[] };
};

const HEADERS: Record<string, "name" | "email" | "phone" | "loyalty_card" | "company" | "tags"> = {
  name: "name", "full name": "name", "customer name": "name", "member name": "name",
  email: "email", "e-mail": "email", "email address": "email",
  phone: "phone", mobile: "phone", "mobile number": "phone", "phone number": "phone", "contact number": "phone",
  "loyalty card": "loyalty_card", "loyalty card number": "loyalty_card", "loyalty card no": "loyalty_card",
  "card number": "loyalty_card", "member id": "loyalty_card", card: "loyalty_card",
  company: "company", organisation: "company", organization: "company",
  tags: "tags", tag: "tags", segment: "tags",
};

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === "," || ch === ";" || ch === "\t") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}

async function parseXlsx(buf: ArrayBuffer): Promise<string[][]> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  const ws = wb.worksheets[0];
  if (!ws) return [];
  const rows: string[][] = [];
  ws.eachRow({ includeEmpty: false }, (r) => {
    const vals: string[] = [];
    for (let c = 1; c <= r.cellCount; c++) {
      const v = r.getCell(c).value as unknown;
      const text =
        v == null ? "" :
        typeof v === "object" && v !== null && "text" in v ? String((v as { text: unknown }).text) :
        typeof v === "object" && v !== null && "result" in v ? String((v as { result: unknown }).result ?? "") :
        typeof v === "object" && v !== null && "hyperlink" in v ? String((v as { hyperlink: string }).hyperlink).replace(/^mailto:/, "") :
        String(v);
      vals.push(text);
    }
    rows.push(vals);
  });
  return rows;
}

export async function importCustomers(_prev: ImportResult, fd: FormData): Promise<ImportResult> {
  await requireStaff();
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose an Excel (.xlsx) or CSV file." };
  if (file.size > 5 * 1024 * 1024) return { error: "The file is larger than 5 MB." };

  const ext = file.name.split(".").pop()?.toLowerCase();
  let rows: string[][];
  try {
    if (ext === "xlsx") rows = await parseXlsx(await file.arrayBuffer());
    else if (ext === "csv" || ext === "txt") rows = parseCsv((await file.text()).replace(/^﻿/, ""));
    else return { error: "Use an Excel .xlsx file or a .csv file (old .xls files: Save As .xlsx first)." };
  } catch {
    return { error: "The file could not be read. Check it's a valid .xlsx or .csv file." };
  }
  if (rows.length < 2) return { error: "The file has no customer rows under the header row." };

  const header = rows[0].map((h) => HEADERS[h.trim().toLowerCase().replace(/[_*]/g, " ").replace(/\s+/g, " ")] ?? null);
  if (!header.includes("email"))
    return { error: 'The first row must contain column names, including an "Email" column.' };
  const body = rows.slice(1);
  if (body.length > 5000) return { error: "Import up to 5,000 customers at a time." };

  const items = body.map((r) => {
    const o: Record<string, string | string[]> = {};
    header.forEach((key, i) => {
      if (!key) return;
      const v = (r[i] ?? "").trim();
      if (key === "tags") o.tags = v.split(/[,;|]/).map((t) => t.trim()).filter(Boolean);
      else o[key] = v;
    });
    return o;
  });

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("import_customers", { p_rows: items });
  if (error) return { error: friendlyError(error) };
  revalidatePath("/customers");
  return { success: "Import finished.", result: data ?? undefined };
}
