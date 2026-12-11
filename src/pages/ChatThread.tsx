import { useEffect, useRef, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useChat } from "@/hooks/useChat";
import { ChatBubble } from "@/components/chat/ChatBubble";
import { ChatInput } from "@/components/chat/ChatInput";
import { ArrowLeft, Loader2 } from "lucide-react";
import { useConversations } from "@/hooks/useConversations";
import { useViewportHeight } from "@/hooks/useViewportHeight";
import { t } from "@/lib/i18n";
import { useBlocks } from "@/hooks/useBlocks";
import { UserSafetyMenu } from "@/components/safety/UserSafetyMenu";
import { ReportSheet } from "@/components/safety/ReportSheet";
import { toast } from "@/hooks/use-toast";

const ChatThread = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { messages, loading, sendMessage, editMessage, deleteMessage, markAsRead } = useChat(id);
  const { conversations } = useConversations();
  const bottomRef = useRef<HTMLDivElement>(null);
  const viewportHeight = useViewportHeight();

  const conversation = conversations.find((c) => c.id === id);
  const title = conversation?.name || "Chat";
  const { isBlocked } = useBlocks();
  const dmPartner = conversation?.type === "dm" ? conversation.otherUserId : null;
  const dmBlocked = !!dmPartner && isBlocked(dmPartner);
  // Messages from users you blocked are hidden in every chat.
  const visibleMessages = messages.filter((m) => m.is_mine || !isBlocked(m.sender_id));
  const [reportMessageId, setReportMessageId] = useState<string | null>(null);

  // Mark as read on mount + when messages change
  useEffect(() => {
    if (id && messages.length > 0) {
      markAsRead();
    }
  }, [id, messages.length, markAsRead]);

  // Auto-scroll to bottom
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  // Keep the latest message visible when the keyboard opens/closes
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [viewportHeight]);

  const handleSend = async (content: string) => {
    const res = await sendMessage(content);
    if (res?.error) {
      const blockedByServer = res.error.message?.includes("user_blocked");
      toast({
        title: blockedByServer ? t("safetyDmBlocked") : t("safetyActionFailed"),
        variant: "destructive",
      });
    }
  };

  return (
    <div
      className="flex flex-col h-screen h-[100dvh] w-full max-w-full overflow-hidden bg-background"
      style={viewportHeight ? { height: `${viewportHeight}px` } : undefined}
    >
      {/* Header */}
      <header className="sticky top-0 bg-background/80 backdrop-blur-sm border-b px-3 pb-3 flex items-center gap-3 z-10 safe-area-top">
        <button aria-label={t("back")}
          onClick={() => {
            if (window.history.length > 1) {
              navigate(-1);
            } else {
              navigate("/messages");
            }
          }}
          className="w-9 h-9 rounded-full bg-muted/20 flex items-center justify-center"
        >
          <ArrowLeft className="w-5 h-5 text-foreground" />
        </button>
        <div className="flex items-center gap-2 min-w-0">
          {conversation?.avatarUrl ? (
            <img src={conversation.avatarUrl} className="w-8 h-8 rounded-full object-cover" alt="" />
          ) : (
            <div className="w-8 h-8 rounded-full bg-primary/20 flex items-center justify-center text-primary font-bold text-sm">
              {conversation?.avatarInitial || "C"}
            </div>
          )}
          <h1 className="font-semibold text-foreground truncate">{title}</h1>
        </div>
        {dmPartner && (
          <UserSafetyMenu
            userId={dmPartner}
            name={title}
            className="ml-auto w-9 h-9 bg-muted/20 border-0"
          />
        )}
      </header>

      {/* Messages */}
      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-3 py-4">
        {loading ? (
          <div className="flex items-center justify-center h-32">
            <Loader2 className="w-6 h-6 animate-spin text-primary" />
          </div>
        ) : visibleMessages.length === 0 ? (
          <div className="flex items-center justify-center h-32">
            <p className="text-sm text-muted-foreground">Nessun messaggio ancora</p>
          </div>
        ) : (
          visibleMessages.map((msg, i) => {
            const prevMsg = visibleMessages[i - 1];
            const showSender = !msg.is_mine && (!prevMsg || prevMsg.sender_id !== msg.sender_id);
            return (
              <ChatBubble
                key={msg.id}
                message={msg}
                showSender={showSender}
                onEdit={editMessage}
                onDelete={deleteMessage}
                onReport={msg.is_mine ? undefined : setReportMessageId}
              />
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      {dmBlocked ? (
        <p className="border-t px-4 py-4 text-center text-sm text-muted-foreground pb-[max(1rem,env(safe-area-inset-bottom))]">
          {t("safetyDmBlocked")}
        </p>
      ) : (
        <ChatInput onSend={handleSend} />
      )}

      <ReportSheet
        open={!!reportMessageId}
        onOpenChange={(open) => !open && setReportMessageId(null)}
        targetType="message"
        targetId={reportMessageId ?? ""}
      />
    </div>
  );
};

export default ChatThread;
