import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { listManagedUsers } from "@/lib/data/admin";
import { ROLE_LABELS } from "@/lib/labels";
import { Alert } from "@/components/ui/alert";
import { Card, CardBody, CardHeader, PageHeader } from "@/components/ui/card";
import { InviteForm } from "@/components/admin/invite-form";
import { UserRow } from "@/components/admin/user-row";

export const metadata: Metadata = { title: "User Master" };

export default async function UsersPage({
  searchParams,
}: PageProps<"/admin/users">) {
  const me = await requireAdmin();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().toLowerCase() : "";
  const roleFilter = typeof sp.role === "string" ? sp.role : "";
  const { users, authError } = await listManagedUsers();

  const filtered = users.filter(
    (u) =>
      (!q ||
        u.email.toLowerCase().includes(q) ||
        u.full_name.toLowerCase().includes(q)) &&
      (!roleFilter || u.role === roleFilter),
  );
  const counts = {
    admin: users.filter((u) => u.is_active && u.role === "admin").length,
    agent: users.filter((u) => u.is_active && u.role === "agent").length,
    requester: users.filter((u) => u.is_active && u.role === "requester")
      .length,
  };

  return (
    <>
      <PageHeader
        title="User Master"
        description={`${counts.admin} admin · ${counts.agent} customer service · ${counts.requester} requesters (active)`}
      />

      {authError && (
        <Alert tone="warning" className="mb-6">
          Couldn&apos;t load sign-in details from Supabase Auth ({authError}).
          Check that SUPABASE_SERVICE_ROLE_KEY is set — inviting and
          deactivating users need it.
        </Alert>
      )}

      <Card className="mb-6">
        <CardHeader
          title="Invite a user"
          description="They'll get an email with a link to set their password."
        />
        <CardBody>
          <InviteForm />
        </CardBody>
      </Card>

      <form className="mb-4 flex flex-col gap-2 sm:flex-row" role="search">
        <input
          name="q"
          defaultValue={q}
          placeholder="Search name or email"
          aria-label="Search users"
          className="border-line bg-surface h-10 flex-1 rounded-lg border px-3 text-sm"
        />
        <select
          name="role"
          defaultValue={roleFilter}
          aria-label="Filter by role"
          className="border-line bg-surface h-10 rounded-lg border px-3 text-sm"
        >
          <option value="">All roles</option>
          {(["admin", "agent", "requester"] as const).map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r]}
            </option>
          ))}
        </select>
        <button
          type="submit"
          className="border-line bg-surface hover:bg-page h-10 rounded-lg border px-4 text-sm font-medium"
        >
          Filter
        </button>
      </form>

      <div className="border-line bg-surface overflow-x-auto rounded-xl border shadow-sm">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="border-line bg-page text-muted border-b text-left text-xs font-semibold tracking-wide uppercase">
            <tr>
              <th scope="col" className="px-4 py-3">
                User
              </th>
              <th scope="col" className="px-4 py-3">
                Role
              </th>
              <th scope="col" className="px-4 py-3">
                Status
              </th>
              <th scope="col" className="px-4 py-3">
                Last sign-in
              </th>
              <th scope="col" className="px-4 py-3">
                Actions
              </th>
            </tr>
          </thead>
          <tbody className="divide-line divide-y">
            {filtered.map((u) => (
              <UserRow key={u.id} user={u} isMe={u.id === me.id} />
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={5} className="text-muted px-4 py-10 text-center">
                  No users match.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
