import "server-only";
import { createClient } from "@/lib/supabase/server";
import type {
  ActivityRow,
  AttachmentRow,
  AvatarStyle,
  CommentRow,
} from "@/types/database";

export type CommentWithAuthor = CommentRow & {
  authorName: string;
  authorKind: "staff" | "requester" | "client" | "unknown";
  authorAvatar?: AvatarStyle;
};

export type ActivityWithActor = ActivityRow & { actorName: string | null };

async function profileNames(ids: string[]) {
  if (ids.length === 0)
    return new Map<
      string,
      { name: string; role: string; avatar: AvatarStyle }
    >();
  const supabase = await createClient();
  const { data } = await supabase
    .from("profiles")
    .select("*") // includes "avatar" once 013 has been run
    .in("id", ids);
  return new Map(
    (data ?? []).map((p) => [
      p.id,
      {
        name: p.full_name || p.email,
        role: p.role,
        avatar: p.avatar ?? ("initials" as AvatarStyle),
      },
    ]),
  );
}

export async function getComments(
  ticketId: string,
): Promise<CommentWithAuthor[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ticket_comments")
    .select("*")
    .eq("ticket_id", ticketId)
    .order("created_at", { ascending: true });
  if (error) throw new Error(`Could not load comments: ${error.message}`);
  const comments = data ?? [];

  const authorIds = [
    ...new Set(
      comments.map((c) => c.author_id).filter((v): v is string => Boolean(v)),
    ),
  ];
  const contactIds = [
    ...new Set(
      comments
        .map((c) => c.author_contact_id)
        .filter((v): v is string => Boolean(v)),
    ),
  ];
  const [profiles, contacts] = await Promise.all([
    profileNames(authorIds),
    contactIds.length
      ? supabase
          .from("contacts")
          .select("id, name, email")
          .in("id", contactIds)
          .then(
            ({ data: rows }) =>
              new Map((rows ?? []).map((c) => [c.id, c.name || c.email])),
          )
      : Promise.resolve(new Map<string, string>()),
  ]);

  return comments.map((c) => {
    if (c.author_contact_id) {
      // Requesters can't read contacts (RLS) - fall back to a neutral label.
      return {
        ...c,
        authorName: contacts.get(c.author_contact_id) ?? "Client",
        authorKind: "client" as const,
      };
    }
    const p = c.author_id ? profiles.get(c.author_id) : undefined;
    if (!p)
      return {
        ...c,
        authorName: "Former user",
        authorKind: "unknown" as const,
      };
    return {
      ...c,
      authorName: p.name,
      authorAvatar: p.avatar,
      authorKind:
        p.role === "requester" ? ("requester" as const) : ("staff" as const),
    };
  });
}

export async function getActivity(
  ticketId: string,
): Promise<ActivityWithActor[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ticket_activity")
    .select("*")
    .eq("ticket_id", ticketId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(200);
  if (error) throw new Error(`Could not load activity: ${error.message}`);
  const rows = data ?? [];
  const names = await profileNames([
    ...new Set(
      rows.map((r) => r.actor_id).filter((v): v is string => Boolean(v)),
    ),
  ]);
  return rows.map((r) => ({
    ...r,
    actorName: r.actor_id
      ? (names.get(r.actor_id)?.name ?? "Former user")
      : null,
  }));
}

export async function getAttachments(
  ticketId: string,
): Promise<(AttachmentRow & { url: string | null })[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("ticket_attachments")
    .select("*")
    .eq("ticket_id", ticketId)
    .order("created_at");
  const rows = data ?? [];
  if (rows.length === 0) return [];
  const { data: signed } = await supabase.storage
    .from("ticket-attachments")
    .createSignedUrls(
      rows.map((r) => r.storage_path),
      60 * 60,
    );
  const urls = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));
  return rows.map((r) => ({ ...r, url: urls.get(r.storage_path) ?? null }));
}
