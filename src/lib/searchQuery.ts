/**
 * Reads a Community search query the way a person means it:
 * "scuole vicino a Genova", "corsi a Livorno", "sessioni in piscina questo weekend",
 * "spot vicino a me". Type, environment and time words become filters; the place
 * after "vicino a" / "near" / "a" / "in" becomes a place; the rest is matched
 * against names. Italian and English. No network, no AI: plain word lists.
 *
 * The search_all database function does the matching; this file only decides
 * what to ask it.
 */

export type SearchKind = "session" | "event" | "course" | "group" | "spot" | "person";
export type GroupType = "school" | "diving_center" | "community";
export type Environment = "sea" | "lake" | "pool" | "deep_pool";
export type TimeKey =
  | "today"
  | "tomorrow"
  | "weekend"
  | "thisWeek"
  | "nextWeek"
  | "thisMonth"
  | "nextMonth"
  | "month";

export interface TimeIntent {
  key: TimeKey;
  /** 0–11, only for key "month" */
  month?: number;
}

export interface ParsedQuery {
  /** Words left for name matching, as typed. */
  text: string;
  /** A place the user named ("Genova" in "scuole vicino a Genova"), as typed. */
  place: string | null;
  nearMe: boolean;
  kinds: SearchKind[];
  groupTypes: GroupType[];
  environments: Environment[];
  time: TimeIntent | null;
}

/** Lower-case, accent-free, punctuation-free; mirrors public.search_norm in SQL. */
export const normalizeSearch = (s: string): string =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

type Phrase = string[];
const p = (...items: string[]): Phrase[] => items.map((i) => i.split(" "));

const NEAR_ME: Phrase[] = p(
  "vicino a me", "vicino me", "intorno a me", "attorno a me", "qui vicino", "qua vicino",
  "nei dintorni", "nelle vicinanze", "vicino casa",
  "near me", "nearby", "around me", "close to me", "close by", "around here",
);

const TIME: Array<[Phrase[], TimeIntent]> = [
  [p("oggi", "stasera", "today", "tonight"), { key: "today" }],
  [p("domani", "tomorrow"), { key: "tomorrow" }],
  [p("questo weekend", "questo fine settimana", "nel weekend", "nel fine settimana", "weekend",
     "fine settimana", "this weekend", "at the weekend", "on the weekend"), { key: "weekend" }],
  [p("settimana prossima", "prossima settimana", "next week"), { key: "nextWeek" }],
  [p("questa settimana", "in settimana", "this week"), { key: "thisWeek" }],
  [p("mese prossimo", "prossimo mese", "next month"), { key: "nextMonth" }],
  [p("questo mese", "this month"), { key: "thisMonth" }],
];

const MONTHS: string[][] = [
  ["gennaio", "january"], ["febbraio", "february"], ["marzo", "march"], ["aprile", "april"],
  ["maggio", "may"], ["giugno", "june"], ["luglio", "july"], ["agosto", "august"],
  ["settembre", "september"], ["ottobre", "october"], ["novembre", "november"], ["dicembre", "december"],
];

/** Words that name a type of result. */
const KIND_WORDS: Array<[Phrase[], { kinds?: SearchKind[]; groupType?: GroupType }]> = [
  [p("centro immersioni", "centri immersioni", "diving center", "diving centre", "dive center",
     "dive centre", "diving", "divings"), { groupType: "diving_center" }],
  [p("scuola", "scuole", "school", "schools", "club", "asd"), { groupType: "school" }],
  [p("community", "communities"), { groupType: "community" }],
  [p("sessione", "sessioni", "session", "sessions", "allenamento", "allenamenti", "training",
     "trainings"), { kinds: ["session"] }],
  // "Uscita didattica" is usually an event of type trip
  [p("uscita", "uscite", "outing", "outings"), { kinds: ["session", "event"] }],
  [p("evento", "eventi", "event", "events", "stage", "stages", "gara", "gare", "competizione",
     "competizioni", "competition", "competitions", "workshop", "workshops", "viaggio", "viaggi",
     "trip", "trips"), { kinds: ["event"] }],
  [p("corso", "corsi", "course", "courses", "lezione", "lezioni", "lesson", "lessons"),
     { kinds: ["course"] }],
  [p("gruppo", "gruppi", "group", "groups", "associazione", "associazioni"), { kinds: ["group"] }],
  [p("spot", "spots", "posto", "posti", "luogo", "luoghi"), { kinds: ["spot"] }],
  [p("persona", "persone", "people", "person", "apneista", "apneisti", "freediver", "freedivers",
     "buddy", "buddies", "compagno", "compagni", "istruttore", "istruttori", "instructor",
     "instructors"), { kinds: ["person"] }],
];

const ENV_WORDS: Array<[Phrase[], Environment[]]> = [
  [p("vasca profonda", "vasche profonde", "deep pool", "deep pools"), ["deep_pool"]],
  [p("piscina", "piscine", "pool", "pools"), ["pool", "deep_pool"]],
  [p("mare", "sea", "ocean", "oceano"), ["sea"]],
  [p("lago", "laghi", "lake", "lakes"), ["lake"]],
];

/** "vicino a Genova": everything after these is the place. */
const STRONG_PREPS: Phrase[] = p(
  "nei pressi di", "nei dintorni di", "dalle parti di", "in zona", "vicino a", "vicino ad",
  "intorno a", "attorno a", "close to", "vicino", "presso", "zona", "near", "around",
);
/** "corsi a Livorno": only a place when the next word is not a keyword. */
const WEAK_PREPS: Phrase[] = p("a", "ad", "in", "at");

/** Words that end a place ("Livorno con Deep Instinct"). */
const PLACE_END = new Set(["con", "per", "e", "ed", "with", "for", "and", "che"]);
/** Linking words inside names ("Lago di Garda"): an environment word followed by one is a name. */
const NAME_LINKS = new Set(["di", "del", "della", "dello", "dei", "degli", "delle", "d", "of"]);

/** English names of places our data stores in Italian. */
const PLACE_ALIASES: Record<string, string> = {
  genoa: "Genova", milan: "Milano", rome: "Roma", turin: "Torino", florence: "Firenze",
  venice: "Venezia", naples: "Napoli", leghorn: "Livorno", padua: "Padova",
  sardinia: "Sardegna", sicily: "Sicilia", tuscany: "Toscana", lombardy: "Lombardia",
  piedmont: "Piemonte", "aosta valley": "Valle d'Aosta", apulia: "Puglia",
  "lake garda": "Lago di Garda", "lake como": "Lago di Como", "lake maggiore": "Lago Maggiore",
  "lake mergozzo": "Lago di Mergozzo", "canary islands": "Canarie", canaries: "Canarie",
  "aeolian islands": "Isole Eolie", "elba island": "Elba", "isle of elba": "Elba",
};

/** "Genoa" -> "Genova"; anything else is returned unchanged. */
export const placeAlias = (place: string): string => PLACE_ALIASES[normalizeSearch(place)] ?? place;

const STOPWORDS = new Set([
  "di", "del", "della", "dello", "dei", "degli", "delle", "da", "dal", "dalla", "dai", "il", "lo",
  "la", "i", "gli", "le", "l", "un", "una", "uno", "e", "ed", "per", "con", "su", "tra", "fra",
  "che", "cerco", "cerca", "trova", "trovami", "voglio", "ci", "sono", "c", "cosa", "dove",
  "quale", "quali", "qualche", "a", "ad", "in", "al", "allo", "alla", "nel", "nella", "sul",
  "sulla", "apnea", "freediving", "freedive", "the", "an", "of", "for", "with", "and", "to",
  "find", "me", "some", "any", "what", "where", "is", "are", "at", "on",
]);

/** "c'è" normalises to "c e": a filler word when every part of it is one. */
const isStopword = (norm: string) => norm.split(" ").every((w) => STOPWORDS.has(w));

interface Token {
  raw: string;
  norm: string;
  used: boolean;
}

const tokenize = (raw: string): Token[] =>
  raw
    .split(/[\s,;]+/)
    .map((r) => ({ raw: r, norm: normalizeSearch(r), used: false }))
    .filter((t) => t.norm !== "");

/** Length of `phrase` if it matches unused tokens starting at i, else 0. */
const matchAt = (tokens: Token[], i: number, phrase: Phrase): number => {
  if (i + phrase.length > tokens.length) return 0;
  for (let k = 0; k < phrase.length; k++) {
    const tok = tokens[i + k];
    if (tok.used || tok.norm !== phrase[k]) return 0;
  }
  return phrase.length;
};

const matchAny = (tokens: Token[], i: number, phrases: Phrase[]): number => {
  let best = 0;
  for (const ph of phrases) best = Math.max(best, matchAt(tokens, i, ph));
  return best;
};

const markUsed = (tokens: Token[], i: number, n: number) => {
  for (let k = i; k < i + n; k++) tokens[k].used = true;
};

const isKeywordAt = (tokens: Token[], i: number): boolean =>
  matchAny(tokens, i, NEAR_ME) > 0 ||
  TIME.some(([ph]) => matchAny(tokens, i, ph) > 0) ||
  MONTHS.some((m) => m.includes(tokens[i].norm)) ||
  KIND_WORDS.some(([ph]) => matchAny(tokens, i, ph) > 0) ||
  ENV_WORDS.some(([ph]) => matchAny(tokens, i, ph) > 0) ||
  isStopword(tokens[i].norm);

const isKindWordAt = (tokens: Token[], i: number): boolean =>
  KIND_WORDS.some(([ph]) => matchAny(tokens, i, ph) > 0);

export const parseSearchQuery = (raw: string): ParsedQuery => {
  const tokens = tokenize(raw);
  const out: ParsedQuery = {
    text: "",
    place: null,
    nearMe: false,
    kinds: [],
    groupTypes: [],
    environments: [],
    time: null,
  };

  // 1. "vicino a me"
  for (let i = 0; i < tokens.length; i++) {
    const n = matchAny(tokens, i, NEAR_ME);
    if (n) {
      markUsed(tokens, i, n);
      out.nearMe = true;
    }
  }

  // 2. Time: "weekend", "domani", "a dicembre"
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].used) continue;
    for (const [phrases, intent] of TIME) {
      const n = matchAny(tokens, i, phrases);
      if (n) {
        markUsed(tokens, i, n);
        out.time ??= intent;
        break;
      }
    }
    if (tokens[i].used) continue;
    const month = MONTHS.findIndex((m) => m.includes(tokens[i].norm));
    if (month >= 0) {
      markUsed(tokens, i, 1);
      const prev = tokens[i - 1];
      if (prev && !prev.used && ["a", "ad", "in", "di", "da", "during"].includes(prev.norm)) prev.used = true;
      out.time ??= { key: "month", month };
    }
  }

  // 3. Place after a preposition
  if (!out.nearMe) {
    for (let i = 0; i < tokens.length && out.place === null; i++) {
      const strong = matchAny(tokens, i, STRONG_PREPS);
      const weak = strong ? 0 : matchAny(tokens, i, WEAK_PREPS);
      const n = strong || weak;
      if (!n) continue;
      const start = i + n;
      if (weak && (start >= tokens.length || tokens[start].used || isKeywordAt(tokens, start))) continue;
      let end = start;
      while (
        end < tokens.length &&
        !tokens[end].used &&
        !PLACE_END.has(tokens[end].norm) &&
        !isKindWordAt(tokens, end)
      ) {
        end++;
      }
      if (end > start) {
        out.place = placeAlias(tokens.slice(start, end).map((t) => t.raw).join(" "));
        markUsed(tokens, i, end - i);
      } else if (strong && tokens[i].norm === "vicino" && n === 1) {
        // "sessioni vicino" on its own means near me
        markUsed(tokens, i, 1);
        out.nearMe = true;
      }
    }
  }

  // 4. Type and environment words
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].used) continue;
    let matched = false;
    for (const [phrases, what] of KIND_WORDS) {
      const n = matchAny(tokens, i, phrases);
      if (!n) continue;
      markUsed(tokens, i, n);
      for (const k of what.kinds ?? []) if (!out.kinds.includes(k)) out.kinds.push(k);
      if (what.groupType && !out.groupTypes.includes(what.groupType)) out.groupTypes.push(what.groupType);
      matched = true;
      break;
    }
    if (matched) continue;
    for (const [phrases, envs] of ENV_WORDS) {
      const n = matchAny(tokens, i, phrases);
      if (!n) continue;
      // "Lago di Garda" is a name, not "lakes"
      const next = tokens[i + n];
      if (next && NAME_LINKS.has(next.norm)) break;
      markUsed(tokens, i, n);
      for (const e of envs) if (!out.environments.includes(e)) out.environments.push(e);
      break;
    }
  }

  // 5. What is left is text. Filler words go, unless nothing else would remain.
  const left = tokens.filter((t) => !t.used);
  const meaningful = left.filter((t) => !isStopword(t.norm));
  const hasIntent =
    out.nearMe || out.place !== null || out.time !== null ||
    out.kinds.length > 0 || out.groupTypes.length > 0 || out.environments.length > 0;
  out.text = (meaningful.length > 0 || hasIntent ? meaningful : left)
    .map((t) => (t.norm in PLACE_ALIASES ? PLACE_ALIASES[t.norm] : t.raw))
    .join(" ");

  return out;
};

/**
 * Which result types to ask for. Explicit type words win; otherwise a group
 * type means groups, an environment means spots and sessions, a time means
 * dated things.
 */
export const effectiveKinds = (q: ParsedQuery): SearchKind[] | null => {
  const kinds = new Set<SearchKind>(q.kinds);
  if (q.groupTypes.length > 0) kinds.add("group");
  if (kinds.size > 0) return [...kinds];
  if (q.environments.length > 0) return ["session", "spot"];
  if (q.time) return ["session", "event", "course"];
  return null;
};

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** The date range a time word stands for, in the device's local time. */
export const timeRange = (time: TimeIntent, now = new Date()): { from: string; to: string } => {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dow = today.getDay(); // 0 = Sunday
  switch (time.key) {
    case "today":
      return { from: iso(today), to: iso(today) };
    case "tomorrow":
      return { from: iso(addDays(today, 1)), to: iso(addDays(today, 1)) };
    case "weekend": {
      if (dow === 0) return { from: iso(today), to: iso(today) };
      const sat = addDays(today, 6 - dow);
      return { from: iso(dow === 6 ? today : sat), to: iso(addDays(sat, 1)) };
    }
    case "thisWeek":
      return { from: iso(today), to: iso(addDays(today, dow === 0 ? 0 : 7 - dow)) };
    case "nextWeek": {
      const monday = addDays(today, dow === 0 ? 1 : 8 - dow);
      return { from: iso(monday), to: iso(addDays(monday, 6)) };
    }
    case "thisMonth":
      return { from: iso(today), to: iso(new Date(today.getFullYear(), today.getMonth() + 1, 0)) };
    case "nextMonth":
      return {
        from: iso(new Date(today.getFullYear(), today.getMonth() + 1, 1)),
        to: iso(new Date(today.getFullYear(), today.getMonth() + 2, 0)),
      };
    case "month": {
      const m = time.month ?? today.getMonth();
      const year = m >= today.getMonth() ? today.getFullYear() : today.getFullYear() + 1;
      const first = new Date(year, m, 1);
      return {
        from: iso(first < today ? today : first),
        to: iso(new Date(year, m + 1, 0)),
      };
    }
  }
};
