import { t } from "@/lib/i18n";

/** "1 membro" / "3 membri" — the plain "{n} members" read "1 members". */
export const memberCount = (n: number | null | undefined): string => {
  const count = n ?? 0;
  return `${count} ${count === 1 ? t("memberOne") : t("members")}`;
};
