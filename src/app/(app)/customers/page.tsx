import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Download, Plus, Search, Upload } from "lucide-react";
import { isStaff, requireUser } from "@/lib/auth";
import {
  CUSTOMER_PAGE_SIZE,
  getCustomerTags,
  listCustomers,
  parseCustomerFilters,
} from "@/lib/data/customers";
import { Alert } from "@/components/ui/alert";
import { LinkButton, buttonClasses } from "@/components/ui/button";
import { Card, PageHeader } from "@/components/ui/card";
import { LocalTime } from "@/components/ui/local-time";
import { Pagination } from "@/components/ui/pagination";
import { Avatar } from "@/components/layout/user-menu";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Customers" };

const control =
  "h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm focus:border-brand-600 focus:ring-2 focus:ring-brand-100 focus:outline-none";

export default async function CustomersPage({ searchParams }: PageProps<"/customers">) {
  const user = await requireUser();
  if (!isStaff(user.role)) redirect("/dashboard?denied=1");
  const sp = await searchParams;
  const f = parseCustomerFilters(sp);

  let result: Awaited<ReturnType<typeof listCustomers>> | null = null;
  let loadError: string | null = null;
  try {
    result = await listCustomers(f);
  } catch (e) {
    loadError = e instanceof Error ? e.message : "Could not load customers.";
  }
  const tags = result ? await getCustomerTags() : [];
  const exportQs = new URLSearchParams(
    Object.entries({ q: f.q, tag: f.tag, has: f.has, sort: f.sort }).filter(([, v]) => v),
  ).toString();

  return (
    <>
      <PageHeader
        title="Customers"
        description="Everyone who contacts support: email and live-chat members, plus requester accounts."
        actions={
          <>
            <a href={`/api/customers/export${exportQs ? `?${exportQs}` : ""}`} className={buttonClasses("secondary")}>
              <Download className="size-4" aria-hidden="true" /> Export
            </a>
            <LinkButton href="/customers/import" variant="secondary">
              <Upload className="size-4" aria-hidden="true" /> Import
            </LinkButton>
            <LinkButton href="/customers/new">
              <Plus className="size-4" aria-hidden="true" /> Add customer
            </LinkButton>
          </>
        }
      />

      {loadError || !result ? (
        <Alert tone="warning">
          Customers need the database update <strong>017_customers.sql</strong>. Run it in the
          Supabase SQL Editor, then reload this page.
          <span className="mt-1 block text-xs opacity-80">{loadError}</span>
        </Alert>
      ) : (
        <>
          <Card className="mb-4">
            <form method="get" className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_auto] lg:items-end">
              <label className="text-sm">
                <span className="text-ink mb-1 block font-medium">Search</span>
                <span className="relative block">
                  <Search className="text-muted pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" aria-hidden="true" />
                  <input
                    type="search"
                    name="q"
                    defaultValue={f.q}
                    placeholder="Name, email, phone, loyalty card, company"
                    className={cn(control, "pl-9")}
                  />
                </span>
              </label>
              <label className="text-sm">
                <span className="text-ink mb-1 block font-medium">Tag</span>
                <select name="tag" defaultValue={f.tag} className={control}>
                  <option value="">All tags</option>
                  {tags.map((t) => (
                    <option key={t.tag} value={t.tag}>
                      {t.tag} ({t.uses})
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm">
                <span className="text-ink mb-1 block font-medium">Show</span>
                <select name="has" defaultValue={f.has} className={control}>
                  <option value="">All customers</option>
                  <option value="open">With open tickets</option>
                  <option value="chat">Have used live chat</option>
                </select>
              </label>
              <label className="text-sm">
                <span className="text-ink mb-1 block font-medium">Sort</span>
                <select name="sort" defaultValue={f.sort} className={control}>
                  <option value="recent">Last contact</option>
                  <option value="tickets">Most tickets</option>
                  <option value="name">Name A–Z</option>
                  <option value="newest">Newest customers</option>
                </select>
              </label>
              <div className="flex gap-2">
                <button type="submit" className={buttonClasses("primary", "md", "flex-1")}>Apply</button>
                <Link href="/customers" className={buttonClasses("ghost")}>Reset</Link>
              </div>
            </form>
          </Card>

          <Card className="overflow-hidden">
            <div className="border-line flex items-center justify-between border-b bg-gradient-to-r from-blue-50/70 to-white px-5 py-3 text-sm">
              <span className="text-ink font-semibold">
                {result.total} {result.total === 1 ? "customer" : "customers"}
              </span>
            </div>
            {result.customers.length === 0 ? (
              <p className="text-muted p-10 text-center text-sm">No customers match these filters.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[56rem] text-sm">
                  <thead className="text-muted bg-slate-50 text-left text-xs tracking-wide uppercase">
                    <tr>
                      <th className="px-5 py-3 font-semibold">Customer</th>
                      <th className="px-3 py-3 font-semibold">Phone</th>
                      <th className="px-3 py-3 font-semibold">Loyalty card</th>
                      <th className="px-3 py-3 font-semibold">Tags</th>
                      <th className="px-3 py-3 text-right font-semibold">Tickets</th>
                      <th className="px-5 py-3 font-semibold">Last contact</th>
                    </tr>
                  </thead>
                  <tbody className="divide-line divide-y">
                    {result.customers.map((c) => (
                      <tr key={c.id} className="hover:bg-blue-50/40">
                        <td className="px-5 py-3">
                          <Link href={`/customers/${c.id}`} className="group flex items-center gap-3">
                            <Avatar name={c.name || c.email} className="size-9 text-xs" />
                            <span className="min-w-0">
                              <span className="text-ink group-hover:text-brand-700 block truncate font-semibold">
                                {c.name || c.email.split("@")[0]}
                                {c.is_blocked && (
                                  <span className="ml-2 rounded bg-red-50 px-1.5 py-0.5 text-[11px] font-semibold text-red-700">Blocked</span>
                                )}
                              </span>
                              <span className="text-muted block truncate text-xs">
                                {c.email}
                                {c.company ? ` · ${c.company}` : ""}
                              </span>
                            </span>
                          </Link>
                        </td>
                        <td className="text-ink px-3 py-3 whitespace-nowrap">{c.phone ?? "—"}</td>
                        <td className="text-ink px-3 py-3 font-mono text-xs whitespace-nowrap">{c.loyalty_card ?? "—"}</td>
                        <td className="px-3 py-3">
                          <span className="flex max-w-56 flex-wrap gap-1">
                            {c.tags.slice(0, 4).map((t) => (
                              <Link
                                key={t}
                                href={`/customers?tag=${encodeURIComponent(t)}`}
                                className="rounded-full bg-violet-50 px-2 py-0.5 text-xs font-medium text-violet-700 ring-1 ring-violet-200 hover:bg-violet-100"
                              >
                                {t}
                              </Link>
                            ))}
                            {c.tags.length > 4 && <span className="text-muted text-xs">+{c.tags.length - 4}</span>}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums">
                          <span className="text-ink font-semibold">{c.ticket_count}</span>
                          {c.open_count > 0 && (
                            <span className="ml-1.5 rounded-full bg-orange-100 px-1.5 py-0.5 text-[11px] font-bold text-orange-700">
                              {c.open_count} open
                            </span>
                          )}
                        </td>
                        <td className="text-muted px-5 py-3 whitespace-nowrap">
                          <LocalTime iso={c.last_contact_at} format="relative" />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
          <Pagination page={f.page} pageSize={CUSTOMER_PAGE_SIZE} total={result.total} params={sp} basePath="/customers" />
        </>
      )}
    </>
  );
}
