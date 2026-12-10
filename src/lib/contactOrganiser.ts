import { supabase } from "@/integrations/supabase/client";
import { getOrCreateDMConversation } from "@/hooks/useConversations";
import { t } from "@/lib/i18n";

export type OrganiserEntityType = "session" | "event" | "course";

const entityLabelKey = {
  session: "entitySession",
  event: "entityEvent",
  course: "entityCourse",
} as const;

export async function sendContactOrganiserMessage(params: {
  currentUserId: string;
  organiserId: string;
  entityType: OrganiserEntityType;
  entityTitle: string;
  text: string;
}): Promise<{ conversationId: string }> {
  const { currentUserId, organiserId, entityType, entityTitle, text } = params;
  const convId = await getOrCreateDMConversation(currentUserId, organiserId);
  const prefix = t("contactMessagePrefix")
    .replace("{title}", entityTitle)
    .replace("{type}", t(entityLabelKey[entityType]));
  const body = `${prefix}\n\n${text.trim()}`;
  const { error } = await supabase.from("messages").insert({
    conversation_id: convId,
    sender_id: currentUserId,
    content: body,
  });
  if (error) throw error;
  return { conversationId: convId };
}

const suggestionKeys = {
  session: ["csSessionLevel", "csSessionGear", "csSessionSeats"],
  event: ["csEventLogistics", "csEventLevel", "csEventMeals"],
  course: ["csCourseProgram", "csCoursePrereq", "csCoursePayment"],
} as const;

/** Resolved at call time so the chips follow the current UI language. */
export const getContactOrganiserSuggestions = (entityType: OrganiserEntityType): string[] =>
  suggestionKeys[entityType].map((key) => t(key));
