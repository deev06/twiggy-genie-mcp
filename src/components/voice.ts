"use client";
/**
 * Voice in and out, using speech built into the browser: no key, no cost. Chrome and Edge support
 * both directions; other browsers may only speak. What you say is sent as ordinary text, so a spoken
 * "yes" passes the same consent check as a typed one.
 */
import { useCallback, useEffect, useRef, useState } from "react";

export type VoiceLang = "en-IN" | "hi-IN";

// The Web Speech API is not in TypeScript's DOM types yet, so only the parts used here are declared.
type Recognition = {
  lang: string; interimResults: boolean; continuous: boolean;
  onresult: (e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void;
  onerror: (e: { error: string }) => void; onend: () => void; start: () => void; stop: () => void; abort: () => void;
};
const RecognitionClass = () => (typeof window === "undefined" ? undefined
  : ((window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition) as (new () => Recognition) | undefined);

const MIC_ERRORS: Record<string, string> = {
  "not-allowed": "Microphone access is blocked. Allow it in the browser's address bar and try again.",
  "service-not-allowed": "Microphone access is blocked. Allow it in the browser's address bar and try again.",
  "audio-capture": "No microphone was found.",
  network: "Speech recognition needs an internet connection.",
};

/** Listens once. Shows words as they are heard, then hands over the final sentence. */
const QUIET_MS = 1600;

export function useListening(lang: VoiceLang, onHeard: (text: string) => void) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState("");
  const active = useRef<Recognition | null>(null);
  const discard = useRef(false);
  const latest = useRef(""); // everything heard so far, including words not yet final
  const heard = useRef(onHeard);
  heard.current = onHeard;
  useEffect(() => setSupported(Boolean(RecognitionClass())), []);
  useEffect(() => () => active.current?.abort(), []);

  const start = useCallback(() => {
    const Rec = RecognitionClass();
    if (!Rec || active.current) return;
    const rec = new Rec();
    rec.lang = lang;
    rec.interimResults = true;
    rec.continuous = false;
    let final = "";
    let quiet: ReturnType<typeof setTimeout> | undefined;
    discard.current = false;
    latest.current = "";
    rec.onresult = (e) => {
      let partial = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i]!;
        if (r.isFinal) final += r[0].transcript; else partial += r[0].transcript;
      }
      latest.current = final + partial;
      setInterim(latest.current);
      // Some languages, Hindi among them, keep listening after the user stops talking.
      // So a pause of 1.6 seconds after some words counts as finished, the same as tapping Done.
      clearTimeout(quiet);
      if (latest.current.trim()) quiet = setTimeout(() => rec.stop(), QUIET_MS);
    };
    rec.onerror = (e) => { if (e.error !== "no-speech" && e.error !== "aborted") setError(MIC_ERRORS[e.error] ?? "Could not hear that. Try again."); };
    rec.onend = () => {
      clearTimeout(quiet);
      active.current = null;
      setListening(false);
      setInterim("");
      // After Done, words still being recognised count too, so nothing said is lost.
      const text = (final.trim() || latest.current.trim());
      if (text && !discard.current) heard.current(text);
    };
    setError("");
    active.current = rec;
    setListening(true);
    rec.start();
  }, [lang]);

  /** Stops listening and throws away anything heard, so nothing is sent. */
  const cancel = useCallback(() => { discard.current = true; active.current?.abort(); }, []);
  /** Stops listening and sends what was heard, for when background noise keeps it listening. */
  const done = useCallback(() => { discard.current = false; active.current?.stop(); }, []);
  return { supported, listening, interim, error, start, cancel, done };
}

/** Text that reads naturally aloud: rupees, not "₹"; no markdown symbols. */
export function forSpeech(text: string) {
  return text.replace(/₹\s?([\d,]+)/g, "$1 rupees").replace(/[*#_`]/g, "").replace(/\s×\s/g, " ").replace(/\n+/g, ". ");
}

/** Reads text aloud in the best voice the device has for the language. */
export function speak(text: string, lang: VoiceLang, onEnd?: () => void) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return onEnd?.();
  const synth = window.speechSynthesis;
  synth.cancel();
  const utterance = new SpeechSynthesisUtterance(forSpeech(text));
  utterance.lang = lang;
  const voices = synth.getVoices();
  utterance.voice = voices.find((v) => v.lang === lang) ?? voices.find((v) => v.lang.startsWith(lang.slice(0, 2))) ?? null;
  utterance.rate = 1.02;
  utterance.onend = () => onEnd?.();
  utterance.onerror = () => onEnd?.();
  synth.speak(utterance);
}

export const stopSpeaking = () => { if (typeof window !== "undefined") window.speechSynthesis?.cancel(); };
