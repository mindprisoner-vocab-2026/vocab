// English -> Arabic translation. Provider is swappable; results are cached in IndexedDB so they work offline afterwards.
import { fetchJson, SERVICE_CONFIG } from './config.js';
import { kvGet, kvSet } from '../js/store.js';
import { isOnline } from './network.js';

const providers = {
  // Free, no key, rate limited (~5000 chars/day anonymous). Replace via your proxy for production volume.
  myMemory: {
    name: 'MyMemory',
    async translate(text) {
      const url = 'https://api.mymemory.translated.net/get?langpair=en%7Car&q=' + encodeURIComponent(text.slice(0, 480));
      const json = await fetchJson(url, { timeout: 5000 });
      const out = json?.responseData?.translatedText;
      if (!out || json.responseStatus !== 200 || /MYMEMORY WARNING|QUERY LENGTH LIMIT/i.test(out)) throw new Error('translation unavailable');
      return out.normalize('NFKC').trim();
    },
  },
};
export function registerTranslationProvider(id, provider) { providers[id] = provider; }
export async function translateToArabic(text) {
  text = String(text || '').trim(); if (!text) return '';
  const key = 'tr:' + text.toLowerCase(); const cached = await kvGet(key); if (cached) return cached;
  if (!isOnline()) return '';
  try {
    const out = await providers[SERVICE_CONFIG.translation].translate(text);
    if (out) await kvSet(key, out); return out;
  } catch { return ''; }
}

/* ---- Arabic -> English. Providers return candidate English words; the app merges and ranks them. ---- */
import { OfflineError, NotFoundError } from './network.js';
export const isArabic = (s) => /[\u0600-\u06FF]/.test(String(s || ''));
const stripTashkeel = (s) => String(s || '').replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[أإآ]/g, 'ا').trim();
function cleanGloss(g) {
  g = String(g || '').replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase().replace(/^(to|a|an|the)\s+/, '');
  if (/\b(ejaculat|semen|sperm|penis|vagina|sex|nude|vulgar|slang)/.test(g)) return '';
  return /^[a-z][a-z' -]{1,27}$/.test(g) && g.split(' ').length <= 3 ? g : '';
}
const arProviders = {
  wiktionary: { name: 'Wiktionary', async candidates(text) {
    const j = await fetchJson('https://en.wiktionary.org/api/rest_v1/page/definition/' + encodeURIComponent(stripTashkeel(text)), { timeout: 5000 });
    const out = [];
    for (const d of j.ar || []) {
      if (/proper/i.test(d.partOfSpeech)) continue;
      for (const def of d.definitions || []) {
        let t = String(def.definition || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').trim();
        if (/^(plural|singulative|verbal noun|masculine|feminine|dual|alternative|[a-z ]*form|[a-z ]*of )\b/i.test(t)) { const m = t.match(/:\s*([^:]+)$/); if (!m) continue; t = m[1]; }
        for (const part of t.split(/[;,\n]/)) { const c = cleanGloss(part); if (c) out.push(c); }
      }
    }
    return out.slice(0, 8);
  } },
  myMemory: { name: 'MyMemory', async candidates(text) {
    const j = await fetchJson('https://api.mymemory.translated.net/get?langpair=ar%7Cen&q=' + encodeURIComponent(text.slice(0, 200)), { timeout: 5000 });
    const out = [j?.responseData?.translatedText, ...(j?.matches || []).filter((m) => +m.quality >= 50 && !/^-/.test(m.translation)).map((m) => m.translation)];
    return out.map(cleanGloss).filter(Boolean).slice(0, 8);
  }, needsCheck: true },
};
export function registerArabicProvider(id, p) { arProviders[id] = p; }
const freqCache = new Map();
async function wordFreq(w) { // occurrences per million words (Datamuse); null if unknown
  if (w.includes(' ')) return null; if (freqCache.has(w)) return freqCache.get(w);
  let f = null; try { const j = await fetchJson('https://api.datamuse.com/words?max=1&md=f&sp=' + encodeURIComponent(w), { timeout: 3000 }); if (j[0]?.word === w) { const t = (j[0].tags || []).find((x) => x.startsWith('f:')); f = t ? parseFloat(t.slice(2)) : 0; } } catch { /* no bonus */ }
  freqCache.set(w, f); return f;
}
async function isRealWord(w) { if (w.includes(' ')) return true; try { const j = await fetchJson('https://api.datamuse.com/words?max=1&sp=' + encodeURIComponent(w), { timeout: 3000 }); return j[0]?.word === w; } catch { return true; } }

// -> { arabic, words: [english candidates, best first] }. Throws OfflineError / NotFoundError with a clear message.
export async function translateToEnglish(arabicText) {
  const text = String(arabicText || '').replace(/\s+/g, ' ').trim(); const key = 'ar2en:' + text;
  const cached = await kvGet(key); if (cached?.length) return { arabic: text, words: cached };
  if (!isOnline()) throw new OfflineError('Arabic search needs an internet connection to find the English word. Type the English word, or open a word you saved earlier.');
  const results = await Promise.all(Object.entries(arProviders).map(async ([id, p]) => {
    try { let c = await p.candidates(text); if (p.needsCheck) { const ok = await Promise.all(c.map(isRealWord)); c = c.filter((_, i) => ok[i]); } return [id, c]; } catch { return [id, null]; }
  }));
  if (results.every(([, c]) => c === null)) throw new Error('The Arabic translation service is not responding. Please try again in a moment.');
  const lists = results.map(([, c]) => c || []); const score = new Map();
  lists.forEach((l, li) => l.forEach((w, i) => score.set(w, (score.get(w) || 0) + (10 - i) + (li === 0 ? 3 : 0))));
  await Promise.all([...score.keys()].map(async (w) => { const f = await wordFreq(w); if (f !== null) score.set(w, score.get(w) + 4 * Math.log10(f + 0.1) + 4); }));
  const words = [...score.entries()].sort((a, b) => b[1] - a[1]).map(([w]) => w).slice(0, 6);
  if (!words.length) throw new NotFoundError('Could not find an English word for “' + text + '”. Check the spelling or try the base form of the word.');
  await kvSet(key, words); return { arabic: text, words };
}
