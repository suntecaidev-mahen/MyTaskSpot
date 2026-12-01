import { getCurrentUser, isStaff } from "@/lib/auth";
import { listCustomers, parseCustomerFilters } from "@/lib/data/customers";

const esc = (v: unknown) => {
  const s = v == null ? "" : String(v);
  // guard against spreadsheet formula injection
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/** Customers (current filters) as CSV for Excel. Staff only. */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user || !user.isActive || !isStaff(user.role))
    return new Response("Not allowed", { status: 403 });

  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const f = { ...parseCustomerFilters(sp), page: 1 };
  const { customers } = await listCustomers(f, 10000);

  const header = ["Name", "Email", "Phone", "Loyalty card", "Company", "Tags", "Tickets", "Open tickets", "Live chats", "Last contact", "Customer since", "Blocked"];
  const lines = [
    header.join(","),
    ...customers.map((c) =>
      [
        c.name, c.email, c.phone, c.loyalty_card, c.company, c.tags.join(", "),
        c.ticket_count, c.open_count, c.chat_count,
        c.last_contact_at?.slice(0, 10), c.created_at.slice(0, 10), c.is_blocked ? "Yes" : "",
      ].map(esc).join(","),
    ),
  ];
  const date = new Date().toISOString().slice(0, 10);
  return new Response(`﻿${lines.join("\r\n")}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="customers-${date}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
