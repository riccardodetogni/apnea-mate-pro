import { t } from "@/lib/i18n";

/** Message for a failed delete_*_cascade RPC, by its error code. */
export const deleteErrorMessage = (error: { message?: string } | null): string => {
  const m = error?.message ?? "";
  if (m.includes("insufficient_privilege")) return t("deleteNoPermission");
  // A closed register is a legal record kept 15 months: retrying never helps,
  // so "try again later" (the old message) was wrong.
  if (m.includes("register_chiuso")) return t("deleteRegisterClosed");
  return t("deleteFailedRetry");
};
