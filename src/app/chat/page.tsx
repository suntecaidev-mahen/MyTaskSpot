import type { Metadata } from "next";
import { MemberChatLoader } from "@/components/chat/member-chat-loader";

export const metadata: Metadata = { title: "Chat with us" };

/** Public live-chat page for members. ?embed=1 = inside the website chat bubble. */
export default async function ChatPage({ searchParams }: PageProps<"/chat">) {
  const embed = (await searchParams).embed === "1";

  if (embed) return <MemberChatLoader embed />;

  return (
    <main className="flex flex-1 items-center justify-center px-4 py-4 sm:py-8">
      <MemberChatLoader embed={false} />
    </main>
  );
}
