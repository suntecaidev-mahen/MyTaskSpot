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
      className={`inline-flex bg-gradient-to-br from-sky-400 to-indigo-600 text-white ring-2 ring-white/70 shrink-0 items-center justify-center rounded-full font-semibold ${className}`}
    >
      {initials(name)}
    </span>
  );
}

/** Signed-in user block shown at the bottom of the (dark) sidebar. */
export function UserMenu({ user }: { user: CurrentUser }) {
  return (
    <div className="flex items-center gap-3">
      <Link
        href="/profile"
        className="flex min-w-0 flex-1 items-center gap-3 rounded-xl p-1.5 hover:bg-white/10"
      >
        <Avatar name={user.fullName} />
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium text-white">
            {user.fullName}
          </span>
          <span className="block truncate text-xs text-blue-200/70">
            {ROLE_LABELS[user.role]}
          </span>
        </span>
      </Link>
      <form action={signOut}>
        <button
          type="submit"
          title="Sign out"
          className="rounded-lg p-2 text-blue-200/70 hover:bg-white/10 hover:text-rose-300"
        >
          <LogOut className="size-4.5" aria-hidden="true" />
          <span className="sr-only">Sign out</span>
        </button>
      </form>
    </div>
  );
}
