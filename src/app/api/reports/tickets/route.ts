import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import {
  describeFilters,
  fetchReport,
  formatInZone,
  parseReportFilters,
} from "@/lib/data/report";
import { buildExcel, buildPdf } from "@/lib/report-export";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_ROWS = 10000;

/** GET /api/reports/tickets?format=xlsx|pdf&issue_type=&from=&to=&status=&priority= */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !user.isActive) {
    return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  }

  const sp = Object.fromEntries(request.nextUrl.searchParams.entries());
  const format = sp.format === "pdf" ? "pdf" : "xlsx";
  const filters = parseReportFilters(sp);

  try {
    const { rows, total, timeZone } = await fetchReport(filters, MAX_ROWS);
    const meta = {
      title: "Ticket report",
      filters: describeFilters(filters),
      generated: `${formatInZone(new Date().toISOString(), timeZone)} (${timeZone}) by ${user.fullName}`,
      total,
      shown: rows.length,
    };
    const stamp = new Date().toISOString().slice(0, 10);

    if (format === "pdf") {
      const pdf = buildPdf(rows, meta);
      return new NextResponse(new Uint8Array(pdf), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="MyTaskSpot-tickets-${stamp}.pdf"`,
          "Cache-Control": "no-store",
        },
      });
    }

    const xlsx = await buildExcel(rows, meta);
    return new NextResponse(new Uint8Array(xlsx), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="MyTaskSpot-tickets-${stamp}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    console.error("Report export failed", e);
    return NextResponse.json(
      { error: "Could not build the report." },
      { status: 500 },
    );
  }
}
