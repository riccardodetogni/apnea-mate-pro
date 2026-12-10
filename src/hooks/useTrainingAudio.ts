import { useRef, useCallback, useState, useEffect, useMemo } from "react";
import { getLanguage, t, TranslationKey } from "@/lib/i18n";
import { CueMode, getCueMode, setCueMode as persistCueMode } from "@/lib/trainingPrefs";
import { TrainingPhase } from "@/types/training";

export type MusicTrack = "ocean" | "focus" | "off";

/** Spoken countdown marks and their phrase. 3-2-1 are spoken as bare numbers. */
const COUNTDOWN_PHRASES: Record<number, TranslationKey> = {
  150: "cue150",
  120: "cue120",
  90: "cue90",
  60: "cue60",
  30: "cue30",
  20: "cue20",
  10: "cue10",
  5: "cue5",
};

/** In "minimal" mode only the last stretch of each phase is announced. */
const MINIMAL_MAX_SECONDS = 10;

export const useTrainingAudio = () => {
  const [cueMode, setCueModeState] = useState<CueMode>(getCueMode);
  const [musicTrack, setMusicTrack] = useState<MusicTrack>("off");
  const audioCtxRef = useRef<AudioContext | null>(null);
  const musicRef = useRef<HTMLAudioElement | null>(null);
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const keepAliveRef = useRef<HTMLAudioElement | null>(null);
  const sessionActiveRef = useRef(false);

  const voiceOn = cueMode !== "haptic";

  // Prime the voice list, and re-read it when the engine finishes loading.
  useEffect(() => {
    if (typeof window === "undefined" || !window.speechSynthesis) return;
    const read = () => {
      const v = window.speechSynthesis.getVoices();
      if (v.length > 0) voicesRef.current = v;
    };
    read();
    window.speechSynthesis.addEventListener("voiceschanged", read);
    return () => window.speechSynthesis.removeEventListener("voiceschanged", read);
  }, []);

  const getAudioCtx = useCallback(() => {
    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioContext();
    }
    return audioCtxRef.current;
  }, []);

  const beep = useCallback((frequency = 880, duration = 150) => {
    if (!voiceOn) return;
    try {
      const ctx = getAudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.value = frequency;
      osc.type = "sine";
      gain.gain.setValueAtTime(0.3, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration / 1000);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + duration / 1000);
    } catch { /* audio unavailable */ }
  }, [voiceOn, getAudioCtx]);

  const selectBestVoice = useCallback((lang: string) => {
    // getVoices() returns [] on its first call in most engines until the async
    // 'voiceschanged' event fires; voicesRef is primed by the effect above.
    const voices = voicesRef.current.length > 0 ? voicesRef.current : window.speechSynthesis.getVoices();
    if (voices.length === 0) return undefined;
    const langPrefix = lang.split("-")[0];
    const matching = voices.filter(v => v.lang.startsWith(langPrefix));
    if (matching.length === 0) return undefined;
    // Prefer premium/remote voices (smoother), then by name quality
    const premiumKeywords = ["siri", "google", "samantha", "alice", "luca", "federica"];
    const scored = matching.map(v => {
      let score = 0;
      if (!v.localService) score += 2; // remote voices tend to be higher quality
      if (premiumKeywords.some(k => v.name.toLowerCase().includes(k))) score += 3;
      return { voice: v, score };
    });
    scored.sort((a, b) => b.score - a.score);
    return scored[0].voice;
  }, []);

  const speak = useCallback((text: string) => {
    if (!voiceOn) return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      const lang = getLanguage() === "it" ? "it-IT" : "en-US";
      utterance.lang = lang;
      utterance.rate = 0.75;
      utterance.pitch = 0.85;
      utterance.volume = 0.9;
      const voice = selectBestVoice(lang);
      if (voice) utterance.voice = voice;
      window.speechSynthesis.speak(utterance);
    } catch { /* audio unavailable */ }
  }, [voiceOn, selectBestVoice]);

  const speakPhase = useCallback((phase: TrainingPhase) => {
    speak(t(phase));
  }, [speak]);

  const speakPreparation = useCallback(() => {
    speak(t("getReady"));
  }, [speak]);

  const speakCountdown = useCallback((seconds: number) => {
    if (cueMode === "minimal" && seconds > MINIMAL_MAX_SECONDS) return;
    if (seconds <= 3 && seconds >= 1) {
      speak(String(seconds));
      return;
    }
    const key = COUNTDOWN_PHRASES[seconds];
    if (key) speak(t(key));
  }, [cueMode, speak]);

  // Background music
  const playMusic = useCallback((track: MusicTrack) => {
    if (musicRef.current) {
      musicRef.current.pause();
      musicRef.current = null;
    }
    setMusicTrack(track);
    if (track === "off") return;

    const file = track === "ocean" ? "/audio/ocean-ambient.mp3" : "/audio/calm-focus.mp3";
    const audio = new Audio(file);
    audio.loop = true;
    audio.volume = 0.15;
    audio.play().catch(() => {});
    musicRef.current = audio;
  }, []);

  /**
   * Keep the audio session genuinely active for the length of a session.
   *
   * With UIBackgroundModes=audio and an AVAudioSession category of .playback,
   * iOS keeps the app running while audio is actually playing — which is what
   * lets the training timer keep ticking with the screen locked. But that only
   * holds while something is playing, so when music is off we loop an
   * inaudible track instead of nothing. This matters most in vibration-only
   * mode, where no cue would otherwise keep the session alive.
   */
  const syncKeepAlive = useCallback(() => {
    const needed = sessionActiveRef.current && musicRef.current === null;
    if (needed && !keepAliveRef.current) {
      const audio = new Audio("/audio/keepalive.m4a");
      audio.loop = true;
      audio.volume = 0.02;
      audio.play().catch(() => {});
      keepAliveRef.current = audio;
    } else if (!needed && keepAliveRef.current) {
      keepAliveRef.current.pause();
      keepAliveRef.current = null;
    }
  }, []);

  /** Called by the timer when a training run begins / ends. */
  const setSessionActive = useCallback(
    (active: boolean) => {
      sessionActiveRef.current = active;
      syncKeepAlive();
    },
    [syncKeepAlive],
  );

  // Switching music on/off flips whether the keep-alive loop is required.
  useEffect(() => {
    syncKeepAlive();
  }, [musicTrack, syncKeepAlive]);

  const setCueMode = useCallback((mode: CueMode) => {
    persistCueMode(mode);
    setCueModeState(mode);
    if (mode === "haptic") {
      try {
        window.speechSynthesis.cancel();
      } catch { /* audio unavailable */ }
    }
  }, []);

  const cleanup = useCallback(() => {
    try {
      window.speechSynthesis.cancel();
    } catch { /* audio unavailable */ }
    if (musicRef.current) {
      musicRef.current.pause();
      musicRef.current = null;
    }
    sessionActiveRef.current = false;
    if (keepAliveRef.current) {
      keepAliveRef.current.pause();
      keepAliveRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  }, []);

  // Memoised: consumers list `audio` in effect/callback deps, and a fresh object
  // every render would re-run those effects on every tick.
  return useMemo(
    () => ({
      cueMode,
      setCueMode,
      beep,
      speak,
      speakPhase,
      speakPreparation,
      speakCountdown,
      cleanup,
      musicTrack,
      playMusic,
      setSessionActive,
    }),
    [cueMode, setCueMode, beep, speak, speakPhase, speakPreparation, speakCountdown, cleanup, musicTrack, playMusic, setSessionActive],
  );
};
