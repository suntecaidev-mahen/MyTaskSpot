import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { getAppSettings } from "@/lib/data/admin";
import { getPrioritySettings } from "@/lib/data/tickets";
import { createClient } from "@/lib/supabase/server";
import { Alert } from "@/components/ui/alert";
import { PageHeader } from "@/components/ui/card";
import { SettingsForm } from "@/components/admin/settings-form";
import { HolidaysCard } from "@/components/admin/holidays-card";

export const metadata: Metadata = { title: "Settings" };

/** YYYY-MM-DD for n days ago (used to hide old holidays). */
function daysAgo(n: number) {
  return new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
}

export default async function SettingsPage() {
  await requireAdmin();
  const supabase = await createClient();
  const [priorities, settings, holidays] = await Promise.all([
    getPrioritySettings(),
    getAppSettings(),
    supabase
      .from("public_holidays")
      .select("*")
      .gte("holiday_date", daysAgo(31))
      .order("holiday_date")
      .then((r) => r.data ?? []),
  ]);

  const migrated =
    priorities.length === 4 &&
    priorities.every((p) => p.final_minutes !== null);

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader
        title="Settings"
        description="SLA, assignment and email rules for everyone."
      />
      {!migrated && (
        <Alert tone="warning">
          The SLA database update hasn&apos;t been run yet. Run{" "}
          <code>009_priority_p3.sql</code> and then{" "}
          <code>010_sla_watchers.sql</code> in the Supabase SQL Editor.
        </Alert>
      )}
      {settings ? (
        <SettingsForm priorities={priorities} settings={settings} />
      ) : (
        <Alert tone="error">
          Settings row not found. Re-run supabase/migrations/001_schema.sql.
        </Alert>
      )}
      <HolidaysCard holidays={holidays} />
    </div>
  );
}
