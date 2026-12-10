import { useState, useCallback } from "react";
import { t } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { Bookmark, X } from "lucide-react";
import { useTrainingPresets } from "@/hooks/useTrainingPresets";
import { TableRow, TrainingMode, TrainingPreset, QuadraticConfig, TableConfig } from "@/types/training";

interface PresetEditorOptions {
  mode: TrainingMode;
  /** The settings currently on screen, as they would be saved. */
  snapshot: () => { config: TableConfig | QuadraticConfig; customRows?: TableRow[] | null };
  /** Put a saved preset's settings on screen. */
  apply: (preset: TrainingPreset) => void;
}

/**
 * Preset list + save/update/delete flow shared by every training setup
 * screen. Pair it with <PresetStrip>, <SavePresetButton> and <PresetDialogs>.
 */
export const usePresetEditor = ({ mode, snapshot, apply }: PresetEditorOptions) => {
  const { presets, savePreset, deletePreset, updatePreset } = useTrainingPresets(mode);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [modified, setModified] = useState(false);
  const [dialog, setDialog] = useState<"save" | "choice" | null>(null);
  const [name, setName] = useState("");
  const [pendingDelete, setPendingDelete] = useState<TrainingPreset | null>(null);

  /** Call whenever the user changes a setting. */
  const markModified = useCallback(() => {
    if (selectedId) setModified(true);
  }, [selectedId]);

  const load = (preset: TrainingPreset) => {
    apply(preset);
    setSelectedId(preset.id);
    setModified(false);
  };

  const openSave = () => {
    if (selectedId && modified) {
      setDialog("choice");
    } else {
      setName("");
      setDialog("save");
    }
  };

  const saveNew = () => {
    if (!name.trim()) return;
    const { config, customRows } = snapshot();
    savePreset.mutate({ name: name.trim(), config, customRows: customRows ?? null });
    setDialog(null);
    setName("");
  };

  const updateSelected = () => {
    if (!selectedId) return;
    const { config, customRows } = snapshot();
    updatePreset.mutate({ id: selectedId, config, customRows: customRows ?? null });
    setModified(false);
    setDialog(null);
  };

  const confirmDelete = () => {
    if (!pendingDelete) return;
    deletePreset.mutate(pendingDelete.id);
    if (pendingDelete.id === selectedId) {
      setSelectedId(null);
      setModified(false);
    }
    setPendingDelete(null);
  };

  return {
    presets,
    selectedId,
    load,
    markModified,
    openSave,
    dialog,
    setDialog,
    name,
    setName,
    saveNew,
    updateSelected,
    pendingDelete,
    setPendingDelete,
    confirmDelete,
    isSaving: savePreset.isPending,
    isUpdating: updatePreset.isPending,
  };
};

type PresetEditor = ReturnType<typeof usePresetEditor>;

interface PresetStripProps {
  editor: PresetEditor;
  summary: (preset: TrainingPreset) => string;
  /** "h s% l%" accent of the mode; the selected card is a gradient from it. */
  hue: string;
}

export const PresetStrip = ({ editor, summary, hue }: PresetStripProps) => {
  if (editor.presets.length === 0) return null;
  return (
    <div>
      <div className="text-xs text-muted-foreground uppercase tracking-wider mb-2">{t("myPresets")}</div>
      <ScrollArea className="w-full whitespace-nowrap">
        <div className="flex gap-2 pb-2">
          {editor.presets.map((p) => {
            const selected = editor.selectedId === p.id;
            return (
              <div
                key={p.id}
                role="button"
                tabIndex={0}
                className={`!rounded-xl !p-3 !min-w-[140px] cursor-pointer flex-shrink-0 relative ${
                  selected ? "border border-white/30 rounded-xl" : "card-session"
                }`}
                // Inline: Tailwind cannot generate classes from a runtime hue.
                style={selected ? { background: `linear-gradient(135deg, hsl(${hue}), hsl(228,80%,58%))` } : undefined}
                onClick={() => editor.load(p)}
                onKeyDown={(e) => e.key === "Enter" && editor.load(p)}
              >
                <div className="text-sm font-semibold text-white truncate pr-6">{p.name}</div>
                <div className={`text-[10px] ${selected ? "text-white/70" : "text-[hsl(var(--card-muted))]"}`}>
                  {summary(p)}
                </div>
                {/* Always visible: a hover-only control never appears on a phone. */}
                <button
                  aria-label={t("deletePreset")}
                  onClick={(e) => {
                    e.stopPropagation();
                    editor.setPendingDelete(p);
                  }}
                  className={`absolute top-1 right-1 w-7 h-7 flex items-center justify-center rounded-full ${
                    selected ? "text-white/80 hover:bg-white/15" : "text-[hsl(var(--card-muted))] hover:bg-white/10"
                  }`}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
        <ScrollBar orientation="horizontal" />
      </ScrollArea>
    </div>
  );
};

export const SavePresetButton = ({ editor }: { editor: PresetEditor }) => (
  <Button
    variant="outline"
    size="icon"
    className="rounded-full h-11 w-11 border-primary/40 text-primary hover:bg-primary/10"
    onClick={editor.openSave}
    aria-label={t("savePreset")}
  >
    <Bookmark className="w-5 h-5" />
  </Button>
);

export const PresetDialogs = ({ editor }: { editor: PresetEditor }) => (
  <>
    <Dialog open={editor.dialog === "save"} onOpenChange={(o) => editor.setDialog(o ? "save" : null)}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{t("savePreset")}</DialogTitle>
        </DialogHeader>
        <Input
          placeholder={t("presetNamePlaceholder")}
          value={editor.name}
          onChange={(e) => editor.setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && editor.saveNew()}
          autoFocus
        />
        <Button onClick={editor.saveNew} disabled={!editor.name.trim() || editor.isSaving}>
          {t("save")}
        </Button>
      </DialogContent>
    </Dialog>

    <Dialog open={editor.dialog === "choice"} onOpenChange={(o) => editor.setDialog(o ? "choice" : null)}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{t("presetModified")}</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <Button variant="primaryGradient" onClick={editor.updateSelected} disabled={editor.isUpdating}>
            {t("updatePreset")}
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              editor.setName("");
              editor.setDialog("save");
            }}
          >
            {t("saveAsNew")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>

    <AlertDialog open={!!editor.pendingDelete} onOpenChange={(o) => !o && editor.setPendingDelete(null)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("deletePreset")}</AlertDialogTitle>
          <AlertDialogDescription>
            {t("deletePresetConfirm")}
            {editor.pendingDelete ? ` «${editor.pendingDelete.name}»` : ""}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
          <AlertDialogAction
            onClick={editor.confirmDelete}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
          >
            {t("delete")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </>
);
