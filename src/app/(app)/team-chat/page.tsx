import type { Metadata } from "next";
import { Suspense } from "react";
import { isStaff, requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Alert } from "@/components/ui/alert";
import { PageHeader } from "@/components/ui/card";
import { TeamChat } from "@/components/team-chat/team-chat";
import type { TeamChatSummary } from "@/types/database";

export const metadata: Metadata = { title: "Team chat" };

export default async function TeamChatPage() {
  const user = await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_team_chats");

  return (
    <>
      <PageHeader
        title="Team chat"
        description={
          isStaff(user.role)
            ? "Chat with colleagues one-to-one or in groups, and share documents, images and videos."
            : "Message our team directly and share documents, images and videos."
        }
      />
      {error ? (
        <Alert tone="warning">
          Team chat needs the database update <strong>016_team_chat.sql</strong>. Run it in the
          Supabase SQL Editor, then reload this page.
          <span className="mt-1 block text-xs opacity-80">{error.message}</span>
        </Alert>
      ) : (
        <Suspense>
          <TeamChat
            initialChats={(data ?? []) as TeamChatSummary[]}
            me={{
              id: user.id,
              name: user.fullName,
              avatar: user.avatar,
              staff: isStaff(user.role),
              admin: user.role === "admin",
            }}
          />
        </Suspense>
      )}
    </>
  );
}
