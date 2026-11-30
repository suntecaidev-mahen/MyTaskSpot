import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { Alert } from "@/components/ui/alert";
import { PageHeader } from "@/components/ui/card";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage({
  searchParams,
}: PageProps<"/dashboard">) {
  const user = await requireUser();
  const params = await searchParams;

  return (
    <>
      {params.welcome && (
        <Alert tone="success" className="mb-6">
          Your password is set. Welcome to MyTaskSpot!
        </Alert>
      )}
      {params.denied && (
        <Alert tone="warning" className="mb-6">
          You don&apos;t have access to that page.
        </Alert>
      )}
      <PageHeader
        title={`Hello, ${user.fullName.split(" ")[0]}`}
        description="Here's what needs attention."
      />
      {/* Phase 5 adds the dashboard widgets here. */}
    </>
  );
}
