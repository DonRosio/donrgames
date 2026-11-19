/**
 * Reads a sentence aloud with the voice of the browser (Web Speech API): no audio file, nothing
 * sent anywhere. A French voice when the system has one; low and a little slow, for the Droïde.
 * Does nothing in a browser without speech synthesis.
 */
export function speak(text: string): void {
  if (typeof speechSynthesis === 'undefined') return;
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'fr-FR';
  const voice = speechSynthesis.getVoices().find((candidate) => candidate.lang.startsWith('fr'));
  if (voice) utterance.voice = voice;
  utterance.pitch = 0.6;
  utterance.rate = 0.95;
  speechSynthesis.cancel();
  speechSynthesis.speak(utterance);
}
