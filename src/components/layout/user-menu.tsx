import Link from "next/link";
import { LogOut } from "lucide-react";
import { signOut } from "@/actions/auth";
import { ROLE_LABELS } from "@/lib/labels";
import type { CurrentUser } from "@/lib/auth";

function initials(name: string) {
  return (
    name
      .split(/[\s@.]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]!.toUpperCase())
      .join("") || "?"
  );
}

export function Avatar({
  name,
  className = "size-9 text-sm",
}: {
  name: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={`bg-brand-100 text-brand-700 inline-flex shrink-0 items-center justify-center rounded-full font-semibold ${className}`}
    >
      {initials(name)}
    </span>
  );
}

/** Signed-in user block shown at the bottom of the sidebar. */
export function UserMenu({ user }: { user: CurrentUser }) {
  return (
    <div className="flex items-center gap-3">
      <Link
        href="/profile"
        className="hover:bg-page flex min-w-0 flex-1 items-center gap-3 rounded-lg p-1"
      >
        <Avatar name={user.fullName} />
        <span className="min-w-0">
          <span className="text-ink block truncate text-sm font-medium">
            {user.fullName}
          </span>
          <span className="text-muted block truncate text-xs">
            {ROLE_LABELS[user.role]}
          </span>
        </span>
      </Link>
      <form action={signOut}>
        <button
          type="submit"
          title="Sign out"
          className="text-muted hover:bg-page hover:text-danger-600 rounded-lg p-2"
        >
          <LogOut className="size-4.5" aria-hidden="true" />
          <span className="sr-only">Sign out</span>
        </button>
      </form>
    </div>
  );
}
