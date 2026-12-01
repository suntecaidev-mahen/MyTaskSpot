import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createCustomer } from "@/actions/customers";
import { isStaff, requireUser } from "@/lib/auth";
import { Card, CardBody, PageHeader } from "@/components/ui/card";
import { CustomerForm } from "@/components/customers/customer-form";

export const metadata: Metadata = { title: "Add customer" };

export default async function NewCustomerPage() {
  const user = await requireUser();
  if (!isStaff(user.role)) redirect("/dashboard?denied=1");
  return (
    <>
      <PageHeader title="Add customer" description="Create a customer record. Their tickets and chats are linked by email." />
      <Card className="max-w-3xl">
        <CardBody>
          <CustomerForm action={createCustomer} withTags submitLabel="Add customer" />
        </CardBody>
      </Card>
    </>
  );
}
