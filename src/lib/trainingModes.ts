import type { TranslationKey } from "@/lib/i18n";
import type { SessionMode } from "@/types/training";
import {
  TableProperties,
  TrendingUp,
  Wind,
  Gauge,
  Shuffle,
  Repeat,
  Footprints,
  Activity,
  Timer,
  type LucideIcon,
} from "lucide-react";

export interface ModeMeta {
  label: TranslationKey;
  desc: TranslationKey;
  Icon: LucideIcon;
  /** "h s% l%" (space syntax, so hsl(hue / alpha) is valid) — icon tint and preset accent. */
  hue: string;
}

/** Display metadata for every training mode, shared by the home screen and the history. */
export const MODE_META: Record<SessionMode, ModeMeta> = {
  co2: { label: "co2Table", desc: "co2TableDesc", Icon: TableProperties, hue: "185 57% 52%" },
  o2: { label: "o2Table", desc: "o2TableDesc", Icon: TrendingUp, hue: "30 90% 55%" },
  mix: { label: "mixTable", desc: "mixTableDesc", Icon: Shuffle, hue: "262 70% 65%" },
  one_breath: { label: "oneBreathTable", desc: "oneBreathTableDesc", Icon: Repeat, hue: "200 80% 55%" },
  walk: { label: "walkTable", desc: "walkTableDesc", Icon: Footprints, hue: "160 60% 45%" },
  wonka: { label: "wonkaTable", desc: "wonkaTableDesc", Icon: Activity, hue: "340 75% 60%" },
  quadratic: { label: "quadraticBreathing", desc: "quadraticBreathingDesc", Icon: Wind, hue: "142 71% 45%" },
  pb_test: { label: "pbTestTitle", desc: "pbTestIntro", Icon: Gauge, hue: "38 92% 50%" },
  static: { label: "freeStatic", desc: "freeStaticDesc", Icon: Timer, hue: "38 92% 50%" },
};
