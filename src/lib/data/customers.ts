import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { CustomerNoteRow, CustomerRow, TicketViewRow } from "@/types/database";

export const CUSTOMER_PAGE_SIZE = 25;

export type CustomerFilters = {
  q: string;
  tag: string;
  /** "" all, "open" = has open tickets, "chat" = has used live chat */
  has: "" | "open" | "chat";
  sort: "recent" | "name" | "tickets" | "newest";
  page: number;
};

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export function parseCustomerFilters(sp: Record<string, string | string[] | undefined>): CustomerFilters {
  const has = first(sp.has);
  const sort = first(sp.sort);
  const page = Number.parseInt(first(sp.page), 10);
  return {
    q: first(sp.q).trim().slice(0, 100),
    tag: first(sp.tag).trim().slice(0, 30),
    has: has === "open" || has === "chat" ? has : "",
    sort: (["recent", "name", "tickets", "newest"] as const).includes(sort as CustomerFilters["sort"])
      ? (sort as CustomerFilters["sort"])
      : "recent",
    page: Number.isFinite(page) && page > 0 ? page : 1,
  };
}

/** Characters with meaning in PostgREST filters are removed from searches. */
const clean = (s: string) => s.replace(/[,()*%\\:"'`]/g, " ").replace(/\s+/g, " ").trim();

export async function listCustomers(f: CustomerFilters, limit = CUSTOMER_PAGE_SIZE) {
  const supabase = await createClient();
  let q = supabase.from("customers_view").select("*", { count: "exact" });

  const term = clean(f.q);
  if (term) {
    q = q.or(
      ["name", "email", "phone", "loyalty_card", "company"].map((c) => `${c}.ilike.*${term}*`).join(","),
    );
  }
  if (f.tag) q = q.contains("tags", [f.tag]);
  if (f.has === "open") q = q.gt("open_count", 0);
  if (f.has === "chat") q = q.gt("chat_count", 0);

  switch (f.sort) {
    case "name":
      q = q.order("name", { ascending: true, nullsFirst: false }).order("email");
      break;
    case "tickets":
      q = q.order("ticket_count", { ascending: false }).order("last_contact_at", { ascending: false });
      break;
    case "newest":
      q = q.order("created_at", { ascending: false });
      break;
    default:
      q = q.order("last_contact_at", { ascending: false, nullsFirst: false });
  }

  const from = (f.page - 1) * limit;
  const { data, count, error } = await q.range(from, from + limit - 1);
  if (error) throw new Error(error.message);
  return { customers: (data ?? []) as CustomerRow[], total: count ?? 0 };
}

export async function getCustomerTags() {
  const supabase = await createClient();
  const { data } = await supabase.rpc("customer_tags");
  return (data ?? []) as { tag: string; uses: number }[];
}

export async function getCustomer(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.from("customers_view").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return data as CustomerRow | null;
}

export type CustomerTicket = Pick<
  TicketViewRow,
  | "id" | "ticket_key" | "title" | "status" | "priority" | "source" | "support_level"
  | "created_at" | "updated_at" | "resolved_at" | "assignee_name" | "is_recurring" | "target_state"
>;

/** All tickets of a customer: from the contact (email / chat) or their requester login. */
export async function getCustomerTickets(c: CustomerRow) {
  const supabase = await createClient();
  let q = supabase
    .from("tickets_view")
    .select("id, ticket_key, title, status, priority, source, support_level, created_at, updated_at, resolved_at, assignee_name, is_recurring, target_state")
    .order("created_at", { ascending: false })
    .limit(200);
  q = c.account_id ? q.or(`contact_id.eq.${c.id},reporter_id.eq.${c.account_id}`) : q.eq("contact_id", c.id);
  const { data } = await q;
  return (data ?? []) as CustomerTicket[];
}

export type CustomerNote = CustomerNoteRow & { authorName: string };

export async function getCustomerNotes(contactId: string): Promise<CustomerNote[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("customer_notes")
    .select("*")
    .eq("contact_id", contactId)
    .order("created_at", { ascending: false })
    .limit(200);
  const notes = (data ?? []) as CustomerNoteRow[];
  const ids = [...new Set(notes.map((n) => n.author_id).filter((v): v is string => Boolean(v)))];
  const { data: people } = ids.length
    ? await supabase.from("profiles").select("id, full_name, email").in("id", ids)
    : { data: [] as { id: string; full_name: string; email: string }[] };
  const names = new Map((people ?? []).map((p) => [p.id, p.full_name || p.email]));
  return notes.map((n) => ({ ...n, authorName: names.get(n.author_id ?? "") ?? "Former user" }));
}
