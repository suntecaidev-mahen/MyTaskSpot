"use client";

import dynamic from "next/dynamic";

// Client-only: the chat reads the saved session from the browser on first render.
const MemberChat = dynamic(
  () => import("./member-chat").then((m) => m.MemberChat),
  { ssr: false },
);

export function MemberChatLoader({ embed }: { embed: boolean }) {
  return <MemberChat embed={embed} />;
}
