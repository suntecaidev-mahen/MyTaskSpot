import type { Metadata } from "next";
import { saveTemplate } from "@/actions/recurring";
import { requireStaff } from "@/lib/auth";
import { getSeriesOptions, getStaffOptions } from "@/lib/data/tickets";
import { Card, CardBody, PageHeader } from "@/components/ui/card";
import { TemplateForm } from "@/components/recurring/template-form";

export const metadata: Metadata = { title: "New scheduled task" };

export default async function NewTemplatePage({
  searchParams,
}: PageProps<"/recurring/templates/new">) {
  await requireStaff();
  const sp = await searchParams;
  const seriesId = typeof sp.series === "string" ? sp.series : null;
  const [staff, series] = await Promise.all([
    getStaffOptions(),
    getSeriesOptions(),
  ]);

  return (
    <div className="max-w-3xl">
      <PageHeader
        title="New scheduled task"
        description="A ticket is created automatically on this schedule, with the target time from its priority."
      />
      <Card>
        <CardBody className="p-5 sm:p-6">
          <TemplateForm
            action={saveTemplate.bind(null, null)}
            defaultSeriesId={seriesId}
            staff={staff}
            series={series}
            cancelHref={seriesId ? `/recurring/${seriesId}` : "/recurring"}
          />
        </CardBody>
      </Card>
    </div>
  );
}
