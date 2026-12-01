import type { Metadata } from "next";
import Link from "next/link";
import { FileSpreadsheet, FileText } from "lucide-react";
import { isStaff, requireUser } from "@/lib/auth";
import {
  REPORT_COLUMNS,
  describeFilters,
  fetchReport,
  parseReportFilters,
  reportQueryString,
} from "@/lib/data/report";
import {
  PRIORITIES,
  PRIORITY_LABELS,
  STATUSES,
  STATUS_LABELS,
} from "@/lib/labels";
import { buttonClasses } from "@/components/ui/button";
import { Card, CardBody, PageHeader } from "@/components/ui/card";

export const metadata: Metadata = { title: "Reports" };

const PREVIEW = 100;

const control =
  "border-line bg-surface h-10 w-full rounded-lg border px-3 text-sm focus:border-brand-600 focus:ring-brand-100 focus:ring-2 focus:outline-none";

export default async function ReportsPage({
  searchParams,
}: PageProps<"/reports">) {
  const user = await requireUser();
  const staff = isStaff(user.role);
  const sp = await searchParams;
  const filters = parseReportFilters(sp);
  const { rows, total, timeZone } = await fetchReport(filters, PREVIEW);
  const qs = reportQueryString(filters);
  const exportHref = (format: "xlsx" | "pdf") =>
    `/api/reports/tickets?format=${format}${qs ? `&${qs}` : ""}`;

  return (
    <>
      <PageHeader
        title="Ticket report"
        description={
          staff
            ? "Filter tickets and download them as Excel or PDF."
            : "Your tickets — filter and download as Excel or PDF."
        }
        actions={
          <>
            <a href={exportHref("xlsx")} className={buttonClasses("secondary")}>
              <FileSpreadsheet
                className="size-4 text-green-700"
                aria-hidden="true"
              />
              Excel
            </a>
            <a href={exportHref("pdf")} className={buttonClasses("secondary")}>
              <FileText className="text-danger-600 size-4" aria-hidden="true" />
              PDF
            </a>
          </>
        }
      />

      <Card className="mb-6">
        <CardBody>
          <form
            method="get"
            className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 lg:items-end"
          >
            <label className="text-sm">
              <span className="text-ink mb-1 block font-medium">Title</span>
              <input
                type="search"
                name="title"
                defaultValue={filters.title}
                maxLength={100}
                placeholder="e.g. OTP"
                className={control}
              />
            </label>
            <label className="text-sm">
              <span className="text-ink mb-1 block font-medium">
                Issue type
              </span>
              <select
                name="issue_type"
                defaultValue={filters.issueType}
                className={control}
              >
                <option value="">All</option>
                <option value="first_time">First time</option>
                <option value="recurring">Recurring</option>
              </select>
            </label>
            <label className="text-sm">
              <span className="text-ink mb-1 block font-medium">
                Created from
              </span>
              <input
                type="date"
                name="from"
                defaultValue={filters.from}
                className={control}
              />
            </label>
            <label className="text-sm">
              <span className="text-ink mb-1 block font-medium">
                Created to
              </span>
              <input
                type="date"
                name="to"
                defaultValue={filters.to}
                className={control}
              />
            </label>
            <label className="text-sm">
              <span className="text-ink mb-1 block font-medium">Status</span>
              <select
                name="status"
                defaultValue={filters.status}
                className={control}
              >
                <option value="">All</option>
                <option value="active">Active (not resolved)</option>
                <option value="done">Resolved or closed</option>
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              <span className="text-ink mb-1 block font-medium">Priority</span>
              <select
                name="priority"
                defaultValue={filters.priority}
                className={control}
              >
                <option value="">All</option>
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p} · {PRIORITY_LABELS[p]}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex gap-2">
              <button
                type="submit"
                className={buttonClasses("primary", "md", "flex-1")}
              >
                Apply
              </button>
              <Link href="/reports" className={buttonClasses("ghost")}>
                Reset
              </Link>
            </div>
          </form>
        </CardBody>
      </Card>

      <p className="text-muted mb-3 text-sm">
        {total} {total === 1 ? "ticket" : "tickets"} ·{" "}
        {describeFilters(filters)} · times in {timeZone}
        {total > PREVIEW &&
          ` · showing the first ${PREVIEW} here; downloads include up to 10,000`}
      </p>

      <div className="border-line bg-surface overflow-x-auto rounded-xl border shadow-sm">
        <table className="w-full min-w-[900px] text-sm">
          <thead className="border-line bg-page text-muted border-b text-left text-xs font-semibold tracking-wide uppercase">
            <tr>
              {REPORT_COLUMNS.map((c) => (
                <th key={c.key} scope="col" className="px-4 py-3">
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-line divide-y">
            {rows.map((r) => (
              <tr key={r.ticketNo} className="align-top">
                <td className="px-4 py-3 font-mono text-xs">
                  <Link
                    href={`/tickets/${r.ticketNo}`}
                    className="text-brand-600 hover:text-brand-700"
                  >
                    {r.ticketNo}
                  </Link>
                </td>
                <td className="px-4 py-3 whitespace-nowrap">{r.created}</td>
                <td className="px-4 py-3">{r.createdBy}</td>
                <td className="text-ink px-4 py-3 font-medium">{r.title}</td>
                <td className="px-4 py-3">{r.issueType}</td>
                <td className="text-muted max-w-sm px-4 py-3">
                  {r.shortDescription}
                </td>
                <td className="px-4 py-3 whitespace-nowrap">
                  {r.closed || "—"}
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td
                  colSpan={REPORT_COLUMNS.length}
                  className="text-muted px-4 py-10 text-center"
                >
                  No tickets match these filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
