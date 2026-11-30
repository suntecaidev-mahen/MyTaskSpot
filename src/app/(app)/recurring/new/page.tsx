import type { Metadata } from "next";
import { createSeries } from "@/actions/recurring";
import { requireStaff } from "@/lib/auth";
import { Card, CardBody, PageHeader } from "@/components/ui/card";
import { SeriesForm } from "@/components/recurring/series-form";

export const metadata: Metadata = { title: "New recurring issue" };

export default async function NewSeriesPage() {
  await requireStaff();
  return (
    <div className="max-w-2xl">
      <PageHeader
        title="New recurring issue"
        description="Track a problem that keeps coming back. Link tickets to it to build up its history."
      />
      <Card>
        <CardBody className="p-5 sm:p-6">
          <SeriesForm
            action={createSeries}
            submitLabel="Create recurring issue"
          />
        </CardBody>
      </Card>
    </div>
  );
}
