/**
 * 100% offline Danish read-aloud helper using the browser's built-in Web Speech API.
 * Wonderful for younger non-readers (like Jacob, age 4!) and safely no-ops when muted or unsupported.
 */

export function isSpeechSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined'
  );
}

export function stopSpeech(): void {
  if (!isSpeechSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore speech cancel errors on Safari edge cases
  }
}

export function speakDanish(text: string, muted = false): boolean {
  if (muted || !isSpeechSupported() || !text.trim()) return false;
  try {
    const synth = window.speechSynthesis;
    synth.cancel();
    const utter = new SpeechSynthesisUtterance(text.replace(/[\u{1F300}-\u{1FAFF}]/gu, '').trim());
    utter.lang = 'da-DK';
    utter.rate = 0.94;
    utter.pitch = 1.06;
    const voices = synth.getVoices();
    const danishVoice =
      voices.find((v) => v.lang.toLowerCase().startsWith('da-dk')) ??
      voices.find((v) => v.lang.toLowerCase().startsWith('da'));
    if (danishVoice) {
      utter.voice = danishVoice;
    }
    synth.speak(utter);
    return true;
  } catch {
    return false;
  }
}
