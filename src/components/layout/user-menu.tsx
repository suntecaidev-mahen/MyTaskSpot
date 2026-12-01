import Link from "next/link";
import { LogOut } from "lucide-react";
import { signOut } from "@/actions/auth";
import { ROLE_LABELS } from "@/lib/labels";
import type { CurrentUser } from "@/lib/auth";
import type { AvatarStyle } from "@/types/database";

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

/** Simple flat portraits for the "man" / "woman" profile picture choice. */
function PersonPicture({ kind }: { kind: "man" | "woman" }) {
  const woman = kind === "woman";
  const bg = `mts-av-${kind}`;
  return (
    <svg viewBox="0 0 40 40" className="size-full">
      <defs>
        <linearGradient id={bg} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={woman ? "#f9a8d4" : "#7dd3fc"} />
          <stop offset="1" stopColor={woman ? "#c026d3" : "#2563eb"} />
        </linearGradient>
        <clipPath id="mts-av-clip">
          <circle cx="20" cy="20" r="20" />
        </clipPath>
      </defs>
      <g clipPath="url(#mts-av-clip)">
        <rect width="40" height="40" fill={`url(#${bg})`} />
        {woman && (
          <path
            d="M10.5 31c-1.6-4.2-1.9-9.4-1-13.4C10.7 11.4 14.9 8 20 8s9.3 3.4 10.5 9.6c.9 4 .6 9.2-1 13.4z"
            fill="#4a2c1d"
          />
        )}
        <path d="M5 42c0-8.6 6.7-13.4 15-13.4S35 33.4 35 42z" fill={woman ? "#be185d" : "#1e3a8a"} />
        <path d="M16.6 26.5h6.8v3.6a3.4 3.4 0 0 1-6.8 0z" fill="#e2a982" />
        <circle cx="20" cy="18.5" r="7.4" fill="#f6cba8" />
        {woman ? (
          <path
            d="M12.6 18.3c.2-5.2 3.4-8.6 7.6-8.6 4.4 0 7.5 3.4 7.6 8.4-2.9-.6-5.7-2.3-7.5-4.8-1.6 2.6-4.4 4.4-7.7 5z"
            fill="#4a2c1d"
          />
        ) : (
          <path
            d="M12.5 17.8c-.5-5.6 3.2-9.2 7.8-9.2 4.9 0 8.1 3.3 7.4 8.8-1-2.7-3.2-4.3-6.1-4.5-2.5 1.7-5.6 2.5-9.1 4.9z"
            fill="#2b1d14"
          />
        )}
        <circle cx="17.3" cy="19.2" r="0.9" fill="#3b2a20" />
        <circle cx="22.7" cy="19.2" r="0.9" fill="#3b2a20" />
        <path d="M18.2 22.4c1.1.9 2.5.9 3.6 0" stroke="#b45f45" strokeWidth="0.9" fill="none" strokeLinecap="round" />
      </g>
    </svg>
  );
}

export function Avatar({
  name,
  avatar = "initials",
  className = "size-9 text-sm",
}: {
  name: string;
  /** "man" / "woman" = picture chosen on the Profile page; otherwise initials */
  avatar?: AvatarStyle | null;
  className?: string;
}) {
  if (avatar === "man" || avatar === "woman")
    return (
      <span
        aria-hidden="true"
        className={`inline-flex shrink-0 overflow-hidden rounded-full ring-2 ring-white/70 ${className}`}
      >
        <PersonPicture kind={avatar} />
      </span>
    );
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
        <Avatar name={user.fullName} avatar={user.avatar} />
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
