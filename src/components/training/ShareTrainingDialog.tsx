import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { t } from "@/lib/i18n";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useMyGroups } from "@/hooks/useMyGroups";
import { useCreateShare, isShareLimitError, NewShare } from "@/hooks/useTrainingShares";
import { Share2, Check, Users } from "lucide-react";

interface ShareTrainingDialogProps {
  /** Everything but the group, title and note, which the dialog asks for. */
  share: Omit<NewShare, "groupId" | "title" | "note">;
  defaultTitle: string;
}

/** "Share with a group" button + dialog, for any training setup screen. */
export const ShareTrainingButton = ({ share, defaultTitle }: ShareTrainingDialogProps) => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="outline"
        size="icon"
        className="rounded-full h-11 w-11 border-primary/40 text-primary hover:bg-primary/10"
        onClick={() => setOpen(true)}
        aria-label={t("shareWithGroup")}
      >
        <Share2 className="w-5 h-5" />
      </Button>
      {open && <ShareTrainingDialog share={share} defaultTitle={defaultTitle} onClose={() => setOpen(false)} />}
    </>
  );
};

const ShareTrainingDialog = ({ share, defaultTitle, onClose }: ShareTrainingDialogProps & { onClose: () => void }) => {
  const navigate = useNavigate();
  const { groups, loading: isLoading } = useMyGroups();
  const create = useCreateShare();
  const [groupId, setGroupId] = useState<string | null>(null);
  const [title, setTitle] = useState(defaultTitle);
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!groupId && groups.length === 1) setGroupId(groups[0].id);
  }, [groups, groupId]);

  const submit = async () => {
    if (!groupId || !title.trim()) return;
    try {
      await create.mutateAsync({ ...share, groupId, title: title.trim().slice(0, 80), note: note.trim() || null });
      const name = groups.find((g) => g.id === groupId)?.name ?? "";
      toast.success(t("sharedWithGroup", { group: name }));
      onClose();
    } catch (e) {
      toast.error(isShareLimitError(e) ? t("shareLimitReached") : t("genericError"));
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("shareWithGroup")}</DialogTitle>
          <DialogDescription>{t("shareWithGroupHint")}</DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <p className="text-sm text-muted-foreground">{t("loading")}</p>
        ) : groups.length === 0 ? (
          <div className="text-center py-4 space-y-3">
            <Users className="w-8 h-8 text-muted-foreground mx-auto" />
            <p className="text-sm text-muted-foreground">{t("shareNoGroups")}</p>
            <Button variant="outline" className="rounded-full" onClick={() => navigate("/groups")}>
              {t("shareFindGroups")}
            </Button>
          </div>
        ) : (
          <>
            <div className="space-y-1.5 max-h-48 overflow-y-auto">
              {groups.map((g) => (
                <button
                  key={g.id}
                  onClick={() => setGroupId(g.id)}
                  className={`w-full rounded-xl border px-3 py-2.5 text-left flex items-center gap-2 transition-colors ${
                    groupId === g.id ? "border-primary bg-primary/10" : "border-border"
                  }`}
                >
                  <span className="flex-1 min-w-0 truncate text-sm text-foreground">{g.name}</span>
                  {groupId === g.id && <Check className="w-4 h-4 text-primary shrink-0" />}
                </button>
              ))}
            </div>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value.slice(0, 80))}
              placeholder={t("shareTitlePlaceholder")}
              aria-label={t("shareTitlePlaceholder")}
            />
            <Textarea
              value={note}
              onChange={(e) => setNote(e.target.value.slice(0, 500))}
              placeholder={t("shareNotePlaceholder")}
              className="text-base min-h-[72px]"
            />
            <Button onClick={submit} disabled={!groupId || !title.trim() || create.isPending}>
              <Share2 className="w-4 h-4" />
              {t("share")}
            </Button>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
};
