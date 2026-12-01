import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { ROLE_LABELS } from "@/lib/labels";
import { createClient } from "@/lib/supabase/server";
import { Card, CardBody, CardHeader, PageHeader } from "@/components/ui/card";
import { SetPasswordForm } from "@/components/auth/set-password-form";
import { NameForm } from "./name-form";
import { AvatarPicker } from "./avatar-picker";
import { PreferencesForm } from "./preferences-form";

export const metadata: Metadata = { title: "My profile" };

export default async function ProfilePage() {
  const user = await requireUser();
  const supabase = await createClient();
  const { data: profile } = await supabase
    .from("profiles")
    .select("notify_prefs, is_available")
    .eq("id", user.id)
    .maybeSingle();

  return (
    <>
      <PageHeader
        title="My profile"
        description={`${user.email} · ${ROLE_LABELS[user.role]}`}
      />
      <div className="grid max-w-2xl gap-6">
        <Card>
          <CardHeader
            title="Profile picture"
            description="Pick the picture shown next to your name."
          />
          <CardBody>
            <AvatarPicker name={user.fullName} current={user.avatar} />
          </CardBody>
        </Card>
        <Card>
          <CardHeader
            title="Your name"
            description="Shown on tickets, comments and emails."
          />
          <CardBody>
            <NameForm
              defaultName={user.hasName ? user.fullName : ""}
            />
          </CardBody>
        </Card>
        <Card>
          <CardHeader
            title="Notifications"
            description="Choose which emails MyTaskSpot sends you."
          />
          <CardBody>
            <PreferencesForm
              role={user.role}
              prefs={(profile?.notify_prefs as Record<string, boolean>) ?? {}}
              isAvailable={profile?.is_available ?? true}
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
