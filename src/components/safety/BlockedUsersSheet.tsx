import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";
import { useBlocks } from "@/hooks/useBlocks";
import { fullName } from "@/lib/format";
import { t } from "@/lib/i18n";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Profile > Blocked users: the list, with unblock. */
export const BlockedUsersSheet = ({ open, onOpenChange }: Props) => {
  const { blockedIds, loading, unblock } = useBlocks();

  const { data: people = [], isLoading } = useQuery({
    queryKey: ["blocked-profiles", blockedIds],
    enabled: open && blockedIds.length > 0,
    queryFn: async () => {
      const { data } = await supabase
        .from("profiles")
        .select("user_id, name, last_name, avatar_url")
        .in("user_id", blockedIds);
      return data || [];
    },
  });

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="max-h-[80vh] overflow-y-auto rounded-t-2xl pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <SheetHeader className="text-left">
          <SheetTitle>{t("safetyBlockedUsers")}</SheetTitle>
        </SheetHeader>
        <div className="mt-4 space-y-2">
          {loading || (blockedIds.length > 0 && isLoading) ? (
            <div className="flex justify-center py-8">
              <Loader2 className="w-5 h-5 animate-spin text-primary" />
            </div>
          ) : blockedIds.length === 0 ? (
            <p className="text-sm text-muted-foreground py-6 text-center">{t("safetyNoBlockedUsers")}</p>
          ) : (
            blockedIds.map((uid) => {
              const p = people.find((x) => x.user_id === uid);
              const name = fullName(p, "—");
              return (
                <div key={uid} className="flex items-center gap-3 rounded-xl border border-border p-3">
                  <Avatar className="w-9 h-9">
                    <AvatarImage src={p?.avatar_url || undefined} />
                    <AvatarFallback>{name.charAt(0).toUpperCase()}</AvatarFallback>
                  </Avatar>
                  <span className="flex-1 text-sm font-medium text-foreground truncate">{name}</span>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={unblock.isPending}
                    onClick={async () => {
                      try {
                        await unblock.mutateAsync(uid);
                        toast({ title: t("safetyUnblocked", { name }) });
                      } catch (e) {
                        toast({ title: t("safetyActionFailed"), description: e instanceof Error ? e.message : undefined, variant: "destructive" });
                      }
                    }}
                  >
                    {t("safetyUnblockUser")}
                  </Button>
                </div>
              );
            })
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
};
