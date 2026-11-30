import "server-only";
import ExcelJS from "exceljs";
import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import { REPORT_COLUMNS, type ReportRow } from "@/lib/data/report";

type Meta = {
  title: string;
  filters: string;
  generated: string;
  total: number;
  shown: number;
};

export async function buildExcel(
  rows: ReportRow[],
  meta: Meta,
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "MyTaskSpot";
  wb.created = new Date();
  const ws = wb.addWorksheet("Tickets", {
    views: [{ state: "frozen", ySplit: 5 }],
    pageSetup: {
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  ws.addRow([meta.title]).font = {
    bold: true,
    size: 14,
    color: { argb: "FF2563EB" },
  };
  ws.addRow([meta.filters]).font = { color: { argb: "FF64748B" } };
  ws.addRow([
    `Generated ${meta.generated} · ${meta.shown} of ${meta.total} tickets`,
  ]).font = {
    color: { argb: "FF64748B" },
  };
  ws.addRow([]);

  const header = ws.addRow(REPORT_COLUMNS.map((c) => c.label));
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.alignment = { vertical: "middle" };
  header.eachCell((cell) => {
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF2563EB" },
    };
    cell.border = { bottom: { style: "thin", color: { argb: "FFE2E8F0" } } };
  });

  for (const r of rows) {
    const row = ws.addRow(REPORT_COLUMNS.map((c) => r[c.key]));
    row.alignment = { vertical: "top", wrapText: true };
  }

  REPORT_COLUMNS.forEach((c, i) => {
    ws.getColumn(i + 1).width = c.width;
  });
  ws.autoFilter = {
    from: { row: 5, column: 1 },
    to: { row: 5 + rows.length, column: REPORT_COLUMNS.length },
  };

  return Buffer.from(await wb.xlsx.writeBuffer());
}

export function buildPdf(rows: ReportRow[], meta: Meta): Buffer {
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(37, 99, 235);
  doc.text("My", 40, 40);
  doc.setTextColor(15, 23, 42);
  doc.text("TaskSpot", 40 + doc.getTextWidth("My"), 40);
  doc.setFontSize(12);
  doc.text(meta.title, 40, 62);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(doc.splitTextToSize(meta.filters, pageWidth - 80), 40, 78);
  doc.text(
    `Generated ${meta.generated} · ${meta.shown} of ${meta.total} tickets`,
    40,
    92,
  );

  const total = REPORT_COLUMNS.reduce((s, c) => s + c.width, 0);
  const usable = pageWidth - 80;

  autoTable(doc, {
    startY: 104,
    head: [REPORT_COLUMNS.map((c) => c.label)],
    body: rows.map((r) => REPORT_COLUMNS.map((c) => r[c.key])),
    styles: {
      font: "helvetica",
      fontSize: 8,
      cellPadding: 4,
      overflow: "linebreak",
      valign: "top",
    },
    headStyles: { fillColor: [37, 99, 235], textColor: 255, fontStyle: "bold" },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: Object.fromEntries(
      REPORT_COLUMNS.map((c, i) => [
        i,
        { cellWidth: (c.width / total) * usable },
      ]),
    ),
    margin: { left: 40, right: 40 },
    didDrawPage: () => {
      const n = doc.getNumberOfPages();
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `Page ${n}`,
        pageWidth - 40,
        doc.internal.pageSize.getHeight() - 20,
        { align: "right" },
      );
    },
  });

  return Buffer.from(doc.output("arraybuffer"));
}
