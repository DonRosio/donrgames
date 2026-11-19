import { useEffect, useState } from 'react';

const supported = () => typeof speechSynthesis !== 'undefined';

/**
 * Reads a sentence aloud with the voice of the browser (Web Speech API): no audio file, nothing
 * sent anywhere. A French voice when the system has one; low and a little slow, for the Droïde.
 * Does nothing in a browser without speech synthesis or without any voice.
 */
export function speak(text: string): void {
  if (!supported()) return;
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'fr-FR';
  const voice = speechSynthesis.getVoices().find((candidate) => candidate.lang.startsWith('fr'));
  if (voice) utterance.voice = voice;
  utterance.pitch = 0.6;
  utterance.rate = 0.95;
  // Chrome drops an utterance spoken right after an unneeded cancel().
  if (speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel();
  speechSynthesis.speak(utterance);
}

/**
 * Whether the browser has a voice to read with. The list arrives asynchronously in Chrome;
 * Chrome and Brave on Linux have none unless started with --enable-speech-dispatcher.
 */
export function useHasVoice(): boolean {
  const [hasVoice, setHasVoice] = useState(
    () => supported() && speechSynthesis.getVoices().length > 0,
  );
  useEffect(() => {
    if (!supported()) return;
    const update = () => setHasVoice(speechSynthesis.getVoices().length > 0);
    update();
    speechSynthesis.addEventListener('voiceschanged', update);
    return () => speechSynthesis.removeEventListener('voiceschanged', update);
  }, []);
  return hasVoice;
}
