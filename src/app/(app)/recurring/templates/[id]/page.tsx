import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Trash2 } from "lucide-react";
import { deleteTemplate, saveTemplate } from "@/actions/recurring";
import { requireStaff } from "@/lib/auth";
import { getTemplate } from "@/lib/data/recurring";
import { getSeriesOptions, getStaffOptions } from "@/lib/data/tickets";
import { Card, CardBody, PageHeader } from "@/components/ui/card";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { TemplateForm } from "@/components/recurring/template-form";

export const metadata: Metadata = { title: "Edit scheduled task" };

export default async function EditTemplatePage({
  params,
}: PageProps<"/recurring/templates/[id]">) {
  await requireStaff();
  const { id } = await params;
  const template = await getTemplate(id);
  if (!template) notFound();
  const [staff, series] = await Promise.all([
    getStaffOptions(),
    getSeriesOptions(),
  ]);

  return (
    <div className="max-w-3xl">
      <PageHeader
        title="Edit scheduled task"
        description={template.title}
        actions={
          <ConfirmButton
            action={deleteTemplate.bind(null, template.id)}
            title="Delete this scheduled task?"
            description="No more tickets will be created. Tickets it already created are kept."
            confirmLabel="Delete"
          >
            <Trash2 className="text-danger-600 size-4" aria-hidden="true" />
            <span className="text-danger-600">Delete</span>
          </ConfirmButton>
        }
      />
      <Card>
        <CardBody className="p-5 sm:p-6">
          <TemplateForm
            action={saveTemplate.bind(null, template.id)}
            template={template}
            staff={staff}
            series={series}
            cancelHref={`/recurring/${template.series_id}`}
          />
        </CardBody>
      </Card>
    </div>
  );
}
