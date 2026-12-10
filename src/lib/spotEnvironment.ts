import { t } from "@/lib/i18n";

const KEYS = { sea: "sea", lake: "lake", pool: "pool", deep_pool: "deepPool" } as const;

/** Spot environment in the app language; pickers used to print the raw "deep_pool". */
export const environmentLabel = (type: string | null | undefined): string =>
  type && type in KEYS ? t(KEYS[type as keyof typeof KEYS]) : type ?? "";
