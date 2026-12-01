import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isStaff, requireUser } from "@/lib/auth";
import { Card, CardBody, PageHeader } from "@/components/ui/card";
import { ImportForm } from "@/components/customers/import-form";

export const metadata: Metadata = { title: "Import customers" };

export default async function ImportCustomersPage() {
  const user = await requireUser();
  if (!isStaff(user.role)) redirect("/dashboard?denied=1");
  return (
    <div className="max-w-3xl">
      <PageHeader
        title="Import customers"
        description="Add or update many customers at once from Excel (.xlsx) or CSV."
      />
      <Card>
        <CardBody className="space-y-5">
          <div className="rounded-2xl bg-blue-50 p-4 text-sm text-blue-900">
            <p className="font-semibold">How it works</p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>The first row must be the column names. <strong>Email</strong> is required; the others are optional:</li>
              <li className="list-none">
                <code className="rounded bg-white px-1.5 py-0.5 text-xs">Name · Email · Phone · Loyalty card · Company · Tags</code>
              </li>
              <li>Customers are matched by <strong>email</strong>: existing ones are updated, new ones are added.</li>
              <li>Empty cells never erase existing details. Tags are added (separate several with commas).</li>
              <li>Up to 5,000 rows and 5 MB per file.</li>
            </ul>
            <a href="/api/customers/template" className="text-brand-700 mt-3 inline-block font-semibold underline">
              Download an Excel template
            </a>
          </div>
          <ImportForm />
        </CardBody>
      </Card>
    </div>
  );
}
