import { isAndroid } from "./capabilities";

// Spoken training cues.
//
// Android's WebView has no Web Speech API: window.speechSynthesis is undefined
// there, so every cue failed silently while music (a plain <audio>) still
// played. On Android the cues go through the system text-to-speech engine
// instead. Browsers and iOS (WKWebView has speechSynthesis) keep the web path.

export interface SpeakOpts {
  /** BCP 47 tag, e.g. "it-IT". */
  lang: string;
  /** 1 is the engine's normal speed. */
  rate: number;
  /** 1 is the engine's normal pitch. */
  pitch: number;
  /** 0 to 1. */
  volume: number;
}

let webVoices: SpeechSynthesisVoice[] = [];
let webVoicesPrimed = false;

/**
 * getVoices() returns [] on its first call in most engines until the async
 * 'voiceschanged' event fires, so start listening as early as possible.
 */
export function primeVoices(): void {
  if (isAndroid || webVoicesPrimed) return;
  if (typeof window === "undefined" || !window.speechSynthesis) return;
  webVoicesPrimed = true;
  const read = () => {
    const v = window.speechSynthesis.getVoices();
    if (v.length > 0) webVoices = v;
  };
  read();
  window.speechSynthesis.addEventListener("voiceschanged", read);
}

function bestWebVoice(lang: string): SpeechSynthesisVoice | undefined {
  const voices = webVoices.length > 0 ? webVoices : window.speechSynthesis.getVoices();
  if (voices.length === 0) return undefined;
  const langPrefix = lang.split("-")[0];
  const matching = voices.filter((v) => v.lang.startsWith(langPrefix));
  if (matching.length === 0) return undefined;
  // Prefer premium/remote voices (smoother), then by name quality.
  const premiumKeywords = ["siri", "google", "samantha", "alice", "luca", "federica"];
  const scored = matching.map((v) => {
    let score = 0;
    if (!v.localService) score += 2;
    if (premiumKeywords.some((k) => v.name.toLowerCase().includes(k))) score += 3;
    return { voice: v, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored[0].voice;
}

/**
 * Speak `text`, cutting off whatever is being said. Fire-and-forget: it never
 * throws, and it does not wait for the utterance to finish.
 */
export function speak(text: string, opts: SpeakOpts): void {
  if (isAndroid) {
    void (async () => {
      try {
        const { TextToSpeech, QueueStrategy } = await import("@capacitor-community/text-to-speech");
        // Resolves when the utterance ends, so it is not awaited by callers.
        await TextToSpeech.speak({
          text,
          lang: opts.lang,
          rate: opts.rate,
          pitch: opts.pitch,
          volume: opts.volume,
          queueStrategy: QueueStrategy.Flush,
        });
      } catch (e) {
        // No engine or no voice data: report it, but never break the timer.
        console.warn("[speech] native speak failed", e);
      }
    })();
    return;
  }

  try {
    if (typeof window === "undefined" || !window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = opts.lang;
    utterance.rate = opts.rate;
    utterance.pitch = opts.pitch;
    utterance.volume = opts.volume;
    const voice = bestWebVoice(opts.lang);
    if (voice) utterance.voice = voice;
    window.speechSynthesis.speak(utterance);
  } catch {
    /* speech unavailable */
  }
}

/** Stop any cue being spoken. Safe to call when nothing is. */
export function stopSpeaking(): void {
  if (isAndroid) {
    void import("@capacitor-community/text-to-speech")
      .then(({ TextToSpeech }) => TextToSpeech.stop())
      .catch(() => {});
    return;
  }
  try {
    window.speechSynthesis?.cancel();
  } catch {
    /* speech unavailable */
  }
}
