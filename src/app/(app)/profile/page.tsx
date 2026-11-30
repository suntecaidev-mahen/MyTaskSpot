import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { ROLE_LABELS } from "@/lib/labels";
import { Card, CardBody, CardHeader, PageHeader } from "@/components/ui/card";
import { SetPasswordForm } from "@/components/auth/set-password-form";
import { NameForm } from "./name-form";

export const metadata: Metadata = { title: "My profile" };

export default async function ProfilePage() {
  const user = await requireUser();

  return (
    <>
      <PageHeader
        title="My profile"
        description={`${user.email} · ${ROLE_LABELS[user.role]}`}
      />
      <div className="grid max-w-2xl gap-6">
        <Card>
          <CardHeader
            title="Your name"
            description="Shown on tickets, comments and emails."
          />
          <CardBody>
            <NameForm
              defaultName={user.fullName === user.email ? "" : user.fullName}
            />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Change password" />
          <CardBody className="-mt-6">
            <SetPasswordForm mode="change" />
          </CardBody>
        </Card>
      </div>
    </>
  );
}
