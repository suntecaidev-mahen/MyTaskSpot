"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isStaff, requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { friendlyError } from "@/lib/utils";
import type { ActionState } from "./types";

/** Staff opened a chat: mark the member's messages as read. */
export async function markChatRead(sessionId: string): Promise<ActionState> {
  const user = await requireUser();
  if (!isStaff(user.role) || !z.guid().safeParse(sessionId).success)
    return { error: "Not allowed." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("chat_sessions")
    .update({ staff_last_read_at: new Date().toISOString() })
    .eq("id", sessionId);
  if (error) return { error: friendlyError(error) };
  return {};
}

/** Pick up a waiting chat. The first agent wins; others are told who took it. */
export async function claimChat(
  ticketId: string,
): Promise<{ ok: boolean; by?: string; error?: string }> {
  const user = await requireUser();
  if (!isStaff(user.role) || !z.guid().safeParse(ticketId).success)
    return { ok: false, error: "Not allowed." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("claim_chat", { p_ticket_id: ticketId });
  if (error) {
    if (/claim_chat/.test(error.message))
      return { ok: false, error: "Chat pick-up needs the database update 015_chat_pickup.sql." };
    return { ok: false, error: friendlyError(error) };
  }
  revalidatePath("/chats");
  revalidatePath("/tickets", "layout");
  return { ok: Boolean(data?.ok), by: data?.by };
}

/** Staff ends a chat (the member sees "chat closed"; the ticket is unchanged). */
export async function endChat(sessionId: string): Promise<ActionState> {
  const user = await requireUser();
  if (!isStaff(user.role) || !z.guid().safeParse(sessionId).success)
    return { error: "Not allowed." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("chat_sessions")
    .update({ status: "ended" })
    .eq("id", sessionId);
  if (error) return { error: friendlyError(error) };
  revalidatePath("/chats");
  return { success: "Chat ended." };
}
