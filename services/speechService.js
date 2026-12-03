// Pronunciation. Order: (1) real recorded audio (from the saved word, else fetched from dictionaryapi.dev, US/UK where available),
// played through a normal audio element; (2) only if no recording exists, the best available local browser voice.
export const speechSupported = () => 'speechSynthesis' in window;
let voices = [];
function loadVoices() { voices = speechSynthesis.getVoices(); }
if (speechSupported()) { loadVoices(); speechSynthesis.addEventListener?.('voiceschanged', loadVoices); }
const GOOD = /(google|natural|neural|enhanced|premium|siri|samantha|daniel|serena|karen|arthur|aaron|libby|sonia|jenny|guy|ava|zira)/i;
const BAD = /(espeak|compact|novelty|bad news|bahh|bells|boing|bubbles|cellos|deranged|good news|hysterical|pipe organ|trinoids|whisper|zarvox|albert|fred|junior|kathy|ralph)/i;
function pickVoice(lang) {
  const l = lang.toLowerCase(); const cand = voices.filter((v) => v.lang.replace('_', '-').toLowerCase() === l && !BAD.test(v.name));
  const pool = cand.length ? cand : voices.filter((v) => v.lang.toLowerCase().startsWith('en') && !BAD.test(v.name));
  const score = (v) => (GOOD.test(v.name) ? 4 : 0) + (v.lang.replace('_', '-').toLowerCase() === l ? 2 : 0) + (/online|neural|natural/i.test(v.name) ? 2 : 0) + (v.localService ? 0.5 : 0);
  return pool.sort((a, b) => score(b) - score(a))[0];
}
const audioCache = new Map(); let current = null;
export async function recordedAudio(word) {
  const w = String(word || '').trim().toLowerCase(); if (!w || /\s/.test(w) || navigator.onLine === false) return null;
  if (audioCache.has(w)) return audioCache.get(w);
  let out = null;
  try {
    const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), 6000); let r; try { r = await fetch('https://api.dictionaryapi.dev/api/v2/entries/en/' + encodeURIComponent(w), { signal: ac.signal }); } finally { clearTimeout(tm); } if (r.ok) {
      const j = await r.json(); const urls = j.flatMap((e) => (e.phonetics || []).map((p) => p.audio)).filter(Boolean).map((u) => (u.startsWith('//') ? 'https:' + u : u));
      out = { us: urls.find((u) => /-us\b|-us\./i.test(u)) || '', uk: urls.find((u) => /-uk\b|-uk\./i.test(u)) || '', any: urls[0] || '' };
      if (!out.us && !out.uk && !out.any) out = null;
    }
  } catch { out = null; }
  audioCache.set(w, out); return out;
}
function tts(text, lang) {
  if (!speechSupported()) return false;
  speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.lang = lang; const v = pickVoice(lang); if (v) u.voice = v; u.rate = 0.92; speechSynthesis.speak(u); return true;
}
function play(src, onFail) {
  try { current?.pause(); } catch { /* ignore */ }
  const a = new Audio(src); current = a; a.preload = 'auto'; a.addEventListener('error', onFail, { once: true }); a.play().catch(onFail); return true;
}
export function speak(text, accent = 'us', audio = {}) {
  const lang = accent === 'uk' ? 'en-GB' : 'en-US'; const isWord = !/\s/.test(String(text).trim());
  const src = isWord ? (audio?.[accent] || audio?.us || audio?.uk) : '';
  if (src && navigator.onLine !== false) return play(src, () => tts(text, lang));
  if (isWord && navigator.onLine !== false) { // look for a real recording, fall back to the local voice if none
    recordedAudio(text).then((a) => { const s = a && (a[accent] || a.any || a.us || a.uk); if (s) play(s, () => tts(text, lang)); else tts(text, lang); }).catch(() => tts(text, lang));
    return true;
  }
  return tts(text, lang);
}

// Read several sentences one after another with the best local voice. Returns { stop }.
export function speakSequence(texts, accent = 'us', onStep) {
  let stopped = false; const lang = accent === 'uk' ? 'en-GB' : 'en-US';
  if (!speechSupported()) return { stop() {}, supported: false };
  speechSynthesis.cancel();
  const items = [...texts];
  items.forEach((t, i) => { const u = new SpeechSynthesisUtterance(t); u.lang = lang; const v = pickVoice(lang); if (v) u.voice = v; u.rate = 0.92; u.onstart = () => { if (!stopped) onStep?.(i); }; u.onend = () => { if (i === items.length - 1) onStep?.(-1); }; speechSynthesis.speak(u); });
  return { stop() { stopped = true; speechSynthesis.cancel(); onStep?.(-1); }, supported: true };
}
