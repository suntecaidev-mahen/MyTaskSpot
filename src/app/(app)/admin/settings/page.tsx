import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { getAppSettings } from "@/lib/data/admin";
import { getPrioritySettings } from "@/lib/data/tickets";
import { Alert } from "@/components/ui/alert";
import { PageHeader } from "@/components/ui/card";
import { SettingsForm } from "@/components/admin/settings-form";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  await requireAdmin();
  const [priorities, settings] = await Promise.all([
    getPrioritySettings(),
    getAppSettings(),
  ]);

  return (
    <div className="max-w-4xl">
      <PageHeader
        title="Settings"
        description="Target times, assignment and email rules for everyone."
      />
      {settings ? (
        <SettingsForm priorities={priorities} settings={settings} />
      ) : (
        <Alert tone="error">
          Settings row not found. Re-run supabase/migrations/001_schema.sql.
        </Alert>
      )}
    </div>
  );
}
