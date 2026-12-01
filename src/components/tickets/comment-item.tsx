"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Lock, Mail } from "lucide-react";
import { deleteComment, editComment } from "@/actions/comments";
import { Avatar } from "@/components/layout/user-menu";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/form";
import { LocalTime } from "@/components/ui/local-time";
import { cn } from "@/lib/utils";
import type { CommentWithAuthor } from "@/lib/data/comments";

const KIND_LABEL = {
  staff: "Staff",
  requester: "Requester",
  client: "Client",
  unknown: "",
} as const;

export function CommentItem({
  comment,
  canEdit,
  canDelete,
}: {
  comment: CommentWithAuthor;
  canEdit: boolean;
  canDelete: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [body, setBody] = useState(comment.body);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const internal = comment.visibility === "internal";

  function save() {
    startTransition(async () => {
      const fd = new FormData();
      fd.set("body", body);
      const res = await editComment(comment.id, fd);
      if (res.error) setError(res.error);
      else {
        setEditing(false);
        setError(undefined);
        router.refresh();
      }
    });
  }

  function remove() {
    if (!window.confirm("Delete this comment?")) return;
    startTransition(async () => {
      const res = await deleteComment(comment.id);
      if (res.error) setError(res.error);
      else router.refresh();
    });
  }

  return (
    <li className="flex gap-3">
      <Avatar
        name={comment.authorName}
        avatar={comment.authorAvatar}
        className="mt-0.5 size-8 text-xs"
      />
      <div
        className={cn(
          "min-w-0 flex-1 rounded-lg border px-4 py-3",
          internal
            ? "border-warning-100 bg-warning-50/70"
            : "border-line bg-surface",
        )}
      >
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          <span className="text-ink font-semibold">{comment.authorName}</span>
          {KIND_LABEL[comment.authorKind] && (
            <span className="text-muted text-xs">
              {KIND_LABEL[comment.authorKind]}
            </span>
          )}
          {internal && (
            <span className="bg-warning-100 text-warning-700 inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium">
              <Lock className="size-3" aria-hidden="true" /> Internal note
            </span>
          )}
          {comment.source === "email" && (
            <span
              className="text-muted inline-flex items-center gap-1 text-xs"
              title="Received by email"
            >
              <Mail className="size-3" aria-hidden="true" /> via email
            </span>
          )}
          <span className="text-muted text-xs">
            · <LocalTime iso={comment.created_at} format="relative" />
            {comment.is_edited && " · edited"}
          </span>
        </div>

        {editing ? (
          <div className="mt-2 space-y-2">
            <Textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={4}
              aria-label="Edit comment"
              maxLength={20000}
            />
            <div className="flex gap-2">
              <Button
                size="sm"
                onClick={save}
                disabled={pending || !body.trim()}
              >
                {pending ? "Saving…" : "Save"}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setEditing(false);
                  setBody(comment.body);
                  setError(undefined);
                }}
                disabled={pending}
              >
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <p className="text-ink mt-1.5 text-sm leading-relaxed break-words whitespace-pre-wrap">
            {comment.body}
          </p>
        )}

        {error && <p className="text-danger-600 mt-2 text-sm">{error}</p>}

        {!editing && (canEdit || canDelete) && (
          <div className="mt-2 flex gap-3 text-xs font-medium">
            {canEdit && (
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="text-muted hover:text-brand-700"
              >
                Edit
              </button>
            )}
            {canDelete && (
              <button
                type="button"
                onClick={remove}
                disabled={pending}
                className="text-muted hover:text-danger-600"
              >
                Delete
              </button>
            )}
          </div>
        )}
      </div>
    </li>
  );
}
