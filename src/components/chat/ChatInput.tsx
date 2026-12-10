import { useState } from "react";
import { Send } from "lucide-react";
import { t } from "@/lib/i18n";

interface Props {
  onSend: (content: string) => Promise<void>;
  disabled?: boolean;
}

export const ChatInput = ({ onSend, disabled }: Props) => {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);

  const handleSend = async () => {
    if (!text.trim() || sending) return;
    setSending(true);
    await onSend(text.trim());
    setText("");
    setSending(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div
      className="flex shrink-0 w-full max-w-full box-border items-end gap-2 p-3 border-t bg-background safe-area-bottom overflow-hidden"
      style={{
        paddingLeft: "max(12px, env(safe-area-inset-left))",
        paddingRight: "max(12px, env(safe-area-inset-right))",
      }}
    >
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder={t("chatPlaceholder")}
        disabled={disabled || sending}
        rows={1}
        /* text-base on phones, not text-sm: iOS auto-zooms the whole page when a
           focused field is under 16px, and WKWebView keeps that zoom after the
           keyboard closes. Zoomed in, the layout viewport is wider than what you
           can see, so the send button on the right edge sits off-screen — which is
           the bug that a year of flex-sizing patches could never reach. The shared
           Input component already guards this the same way; this raw textarea was
           the one field in the app that missed it. */
        className="min-w-0 w-0 flex-1 resize-none break-words rounded-xl border border-border bg-muted/10 px-3 py-2.5 text-base md:text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 max-h-24"
        style={{ minHeight: 40, overflowWrap: "anywhere" }}
      />
      <button
        onClick={handleSend}
        aria-label={t("send")}
        disabled={!text.trim() || sending || disabled}
        className="w-10 h-10 min-w-[40px] basis-10 flex-none rounded-full bg-primary text-primary-foreground flex items-center justify-center disabled:opacity-40 transition-opacity"
      >
        <Send className="w-4 h-4" />
      </button>
    </div>
  );
};
