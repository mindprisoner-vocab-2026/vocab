// Pronunciation via the Web Speech API (works offline in most browsers); falls back to dictionary audio when online.
export const speechSupported = () => 'speechSynthesis' in window;
let voices = [];
function loadVoices() { voices = speechSynthesis.getVoices(); }
if (speechSupported()) { loadVoices(); speechSynthesis.addEventListener?.('voiceschanged', loadVoices); }
function pickVoice(lang) {
  return voices.find((v) => v.lang.replace('_', '-') === lang) || voices.find((v) => v.lang.toLowerCase().startsWith(lang.slice(0, 2).toLowerCase()) && v.lang.toLowerCase().includes(lang.slice(3).toLowerCase())) || voices.find((v) => v.lang.startsWith('en'));
}
export function speak(text, accent = 'us', audio = {}) {
  const lang = accent === 'uk' ? 'en-GB' : 'en-US';
  if (speechSupported()) {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text); u.lang = lang; const v = pickVoice(lang); if (v) u.voice = v; u.rate = 0.9;
    speechSynthesis.speak(u); return true;
  }
  const src = audio[accent] || audio.us || audio.uk;
  if (src && navigator.onLine !== false) { new Audio(src).play().catch(() => {}); return true; }
  return false;
}
