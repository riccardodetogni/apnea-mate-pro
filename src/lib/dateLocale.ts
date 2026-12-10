import { enGB, it } from "date-fns/locale";
import { getLanguage } from "@/lib/i18n";

/** date-fns locale for the app language; hardcoded `it` showed Italian months in the English UI. */
export const dateFnsLocale = () => (getLanguage() === "en" ? enGB : it);
