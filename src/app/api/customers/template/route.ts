import ExcelJS from "exceljs";
import { getCurrentUser, isStaff } from "@/lib/auth";

/** Excel template for the customer import. Staff only. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user || !isStaff(user.role)) return new Response("Not allowed", { status: 403 });

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Customers");
  ws.columns = [
    { header: "Name", key: "name", width: 26 },
    { header: "Email", key: "email", width: 30 },
    { header: "Phone", key: "phone", width: 16 },
    { header: "Loyalty card", key: "card", width: 18 },
    { header: "Company", key: "company", width: 24 },
    { header: "Tags", key: "tags", width: 28 },
  ];
  ws.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF2563EB" } };
  ws.addRow({ name: "Ivan Tan", email: "ivan.tan@example.com", phone: "+65 9123 4567", card: "LC-000123", company: "", tags: "VIP, Carpark user" });
  const buf = await wb.xlsx.writeBuffer();
  return new Response(buf, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="customer-import-template.xlsx"',
      "Cache-Control": "no-store",
    },
  });
}
