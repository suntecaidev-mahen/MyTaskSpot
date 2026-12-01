"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  changeUserRole,
  renameUser,
  resendInvite,
  setUserActive,
  setUserAvailable,
  setUserTeam,
} from "@/actions/admin";
import { SUPPORT_LEVELS, SUPPORT_TEAMS } from "@/lib/labels";
import type { ActionState } from "@/actions/types";
import { Avatar } from "@/components/layout/user-menu";
import { Select } from "@/components/ui/form";
import { LocalTime } from "@/components/ui/local-time";
import { cn } from "@/lib/utils";
import type { ManagedUser } from "@/lib/data/admin";

const STATUS_STYLE = {
  active: "bg-green-50 text-green-700",
  invited: "bg-brand-50 text-brand-700",
  deactivated: "bg-slate-100 text-slate-500",
} as const;
const STATUS_LABEL = {
  active: "Active",
  invited: "Invited",
  deactivated: "Deactivated",
} as const;

const linkBtn =
  "text-xs font-medium text-muted hover:text-ink disabled:opacity-50";

export function UserRow({ user, isMe }: { user: ManagedUser; isMe: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ tone: "error" | "ok"; text: string }>();
  const [editingName, setEditingName] = useState(false);
  const [name, setName] = useState(user.full_name);

  const run = (fn: () => Promise<ActionState>) =>
    start(async () => {
      setMsg(undefined);
      const res = await fn();
      if (res.error) setMsg({ tone: "error", text: res.error });
      else {
        if (res.success) setMsg({ tone: "ok", text: res.success });
        router.refresh();
      }
    });

  return (
    <tr className={cn("align-top", !user.is_active && "opacity-70")}>
      <td className="px-4 py-3">
        <div className="flex items-start gap-3">
          <Avatar
            name={user.full_name || user.email}
            avatar={user.avatar}
            className="size-9 text-sm"
          />
          <div className="min-w-0">
            {editingName ? (
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  run(async () => {
                    const r = await renameUser(user.id, name);
                    if (!r.error) setEditingName(false);
                    return r;
                  });
                }}
              >
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={100}
                  aria-label="Full name"
                  className="border-line h-8 rounded-md border px-2 text-sm"
                  autoFocus
                />
                <button
                  type="submit"
                  disabled={pending}
                  className="text-brand-600 text-sm font-medium"
                >
                  Save
                </button>
              </form>
            ) : (
              <p className="text-ink font-medium">
                {user.full_name || (
                  <span className="text-muted italic">No name</span>
                )}
                {isMe && (
                  <span className="text-muted ml-1 text-xs font-normal">
                    (you)
                  </span>
                )}
              </p>
            )}
            <p className="text-muted truncate text-sm">{user.email}</p>
            {msg && (
              <p
                className={cn(
                  "mt-1 text-xs",
                  msg.tone === "error" ? "text-danger-600" : "text-green-700",
                )}
              >
                {msg.text}
              </p>
            )}
          </div>
        </div>
      </td>
      <td className="px-4 py-3">
        <Select
          aria-label={`Role for ${user.email}`}
          value={user.role}
          disabled={pending || isMe}
          onChange={(e) => run(() => changeUserRole(user.id, e.target.value))}
          className="h-9 w-44"
        >
          <option value="requester">Requester</option>
          <option value="agent">Customer Service</option>
          <option value="admin">Admin</option>
        </Select>
        {user.role !== "requester" && user.support_level && (
          <Select
            aria-label={`Support team for ${user.email}`}
            value={user.support_level}
            disabled={pending}
            onChange={(e) => run(() => setUserTeam(user.id, e.target.value))}
            className="mt-2 h-9 w-44"
          >
            {SUPPORT_LEVELS.map((l) => (
              <option key={l} value={l}>
                {l} · {SUPPORT_TEAMS[l]}
              </option>
            ))}
          </Select>
        )}
        {user.role === "agent" && user.is_active && (
          <label className="text-muted mt-2 flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={user.is_available}
              disabled={pending}
              onChange={(e) =>
                run(() => setUserAvailable(user.id, e.target.checked))
              }
              className="accent-brand-600"
            />
            Available for round-robin
          </label>
        )}
      </td>
      <td className="px-4 py-3">
        <span
          className={cn(
            "rounded-md px-2 py-0.5 text-xs font-medium",
            STATUS_STYLE[user.status],
          )}
        >
          {STATUS_LABEL[user.status]}
        </span>
      </td>
      <td className="text-muted px-4 py-3 text-sm">
        {user.lastSignInAt ? (
          <LocalTime iso={user.lastSignInAt} format="relative" />
        ) : (
          "Never"
        )}
      </td>
      <td className="px-4 py-3">
        <div className="flex flex-wrap gap-x-3 gap-y-1">
          <button
            type="button"
            className={linkBtn}
            disabled={pending}
            onClick={() => setEditingName((v) => !v)}
          >
            {editingName ? "Cancel" : "Rename"}
          </button>
          {user.status === "invited" && (
            <button
              type="button"
              className={linkBtn}
              disabled={pending}
              onClick={() => run(() => resendInvite(user.id))}
            >
              Resend invite
            </button>
          )}
          {!isMe &&
            (user.is_active ? (
              <button
                type="button"
                className={cn(linkBtn, "hover:text-danger-600")}
                disabled={pending}
                onClick={() => {
                  if (
                    window.confirm(
                      `Deactivate ${user.email}? They will be signed out and unable to sign in.`,
                    )
                  )
                    run(() => setUserActive(user.id, false));
                }}
              >
                Deactivate
              </button>
            ) : (
              <button
                type="button"
                className={linkBtn}
                disabled={pending}
                onClick={() => run(() => setUserActive(user.id, true))}
              >
                Reactivate
              </button>
            ))}
        </div>
      </td>
    </tr>
  );
}
