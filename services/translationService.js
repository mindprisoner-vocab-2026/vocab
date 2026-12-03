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
