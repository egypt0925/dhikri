// Web Speech API wrapper (TTS). Guards everywhere: iOS Safari supports
// speechSynthesis, but Arabic voices depend on the device.

export interface SpeakOptions {
  voiceURI?: string;
  rate?: number; // 0.5–1.5 in our settings
  volume?: number; // 0–1
  onEnd?: () => void;
}

export function speechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

/** Arabic voices available on this device (may be empty until voices load). */
export function getArabicVoices(): SpeechSynthesisVoice[] {
  if (!speechSupported()) return [];
  return window.speechSynthesis
    .getVoices()
    .filter((v) => v.lang.toLowerCase().startsWith('ar'));
}

/** Subscribe to voice list changes; returns an unsubscribe function. */
export function onVoicesChanged(cb: () => void): () => void {
  if (!speechSupported()) return () => {};
  window.speechSynthesis.addEventListener('voiceschanged', cb);
  return () => window.speechSynthesis.removeEventListener('voiceschanged', cb);
}

/** Clean Quranic marks/symbols so TTS pronounces the text sensibly. */
function cleanForSpeech(text: string): string {
  return text
    .replace(/ﷺ/g, 'صلى الله عليه وسلم')
    .replace(/[۝ۚۗۖۛۜ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function speak(text: string, opts: SpeakOptions = {}): boolean {
  if (!speechSupported()) return false;
  const synth = window.speechSynthesis;
  synth.cancel(); // stop anything currently speaking
  const utter = new SpeechSynthesisUtterance(cleanForSpeech(text));
  utter.lang = 'ar-SA';
  utter.rate = opts.rate ?? 0.9;
  utter.volume = opts.volume ?? 1;
  if (opts.voiceURI) {
    const voice = synth.getVoices().find((v) => v.voiceURI === opts.voiceURI);
    if (voice) {
      utter.voice = voice;
      utter.lang = voice.lang;
    }
  }
  if (opts.onEnd) {
    utter.onend = opts.onEnd;
    utter.onerror = opts.onEnd;
  }
  synth.speak(utter);
  return true;
}

export function stopSpeaking(): void {
  if (speechSupported()) window.speechSynthesis.cancel();
}

export function isSpeaking(): boolean {
  return speechSupported() && window.speechSynthesis.speaking;
}
