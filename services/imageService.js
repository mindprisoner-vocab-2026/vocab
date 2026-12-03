// Photos. Provider chain; each provider: { name, needsKey, search(term, {limit}) -> [{url,thumb,credit,source}] }.
// Wikimedia works with no key. Unsplash/Pexels must go through YOUR proxy (keys stay server-side) - see server/proxy-example.
import { fetchJson, SERVICE_CONFIG } from './config.js';
import { requireOnline } from './network.js';
import { getSettings, kvGet } from '../js/store.js';
import { dbGet, dbPut } from '../js/db.js';

const IMG_RE = /\.(jpe?g|png)(\?|$)/i;
const providers = {
  wikimedia: {
    name: 'Wikimedia Commons', needsKey: false,
    async search(term, { limit = 12 } = {}) {
      const url = 'https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrnamespace=6&gsrlimit=' + (limit * 2) +
        '&gsrsearch=' + encodeURIComponent(term + ' filetype:bitmap') + '&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=500&iiextmetadatafilter=Artist';
      const json = await fetchJson(url);
      const pages = Object.values(json?.query?.pages || {}).sort((a, b) => a.index - b.index);
      return pages.map((p) => p.imageinfo?.[0]).filter((i) => i?.thumburl && IMG_RE.test(i.url))
        .map((i) => ({ url: i.thumburl, thumb: i.thumburl, credit: (i.extmetadata?.Artist?.value || 'Wikimedia Commons').replace(/<[^>]+>/g, '').slice(0, 60), source: 'Wikimedia Commons' })).slice(0, limit);
    },
    async main(term, firstPos = 'noun') {
      if (firstPos !== 'noun' && term.includes(' ') === false) return null; // abstract/verb/adjective words: Wikipedia articles are usually unrelated, use photo search instead
      try {
        const j = await fetchJson('https://en.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(term.replace(/ /g, '_')));
        const personLike = /\b(born|died|\d{4}\s*[–-]\s*\d{4}|actor|actress|singer|writer|politician|footballer|poet|novelist|painter)\b/i.test((j.description || '') + ' ' + (j.extract || '').slice(0, 160));
        if (j.type === 'standard' && !personLike && j.thumbnail?.source) return { url: j.thumbnail.source.replace(/\/\d+px-/, '/500px-'), credit: 'Wikipedia', source: 'Wikipedia' };
      } catch { /* fall through to search */ }
      return null;
    },
  },
  proxy: {
    name: 'Your photo proxy (Unsplash/Pexels)', needsKey: true,
    async search(term, { limit = 12 } = {}) {
      const { photoProxyUrl } = await getSettings();
      if (!photoProxyUrl) return [];
      const json = await fetchJson(photoProxyUrl.replace(/\/$/, '') + '/photos?q=' + encodeURIComponent(term) + '&limit=' + limit);
      return (json.results || []).map((r) => ({ url: r.url, thumb: r.thumb || r.url, credit: r.credit || '', source: r.source || 'proxy' }));
    },
  },
};
export function registerPhotoProvider(id, p) { providers[id] = p; }

export function placeholderImage(term) {
  const hue = [...term].reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue},70%,60%)"/><stop offset="1" stop-color="hsl(${(hue + 60) % 360},70%,45%)"/></linearGradient></defs><rect width="640" height="400" fill="url(#g)"/><text x="320" y="215" text-anchor="middle" font-family="Georgia,serif" font-size="${term.length > 12 ? 44 : 72}" fill="#fff" font-weight="700">${term.replace(/[<>&]/g, '')}</text></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
export async function searchPhotos(term, opts = {}) {
  requireOnline('Finding new photos');
  const results = []; let lastErr;
  for (const id of SERVICE_CONFIG.photos.concat((await getSettings()).photoProxyUrl && !SERVICE_CONFIG.photos.includes('proxy') ? ['proxy'] : [])) {
    try { results.push(...(await providers[id].search(term, opts))); } catch (e) { lastErr = e; }
  }
  if (!results.length && lastErr) throw new Error('The photo service is not responding. Please try again later.');
  return results;
}
export async function findMainImage(term, firstPos = 'noun') {
  requireOnline('Finding a photo');
  const wiki = await providers.wikimedia.main?.(term, firstPos);
  if (wiki) return wiki;
  const found = await searchPhotos(term, { limit: 1 }).catch(() => []);
  return found[0] ? { url: found[0].url, credit: found[0].credit, source: found[0].source } : null;
}

/* ---- local image store (offline) ---- */
export async function saveImageLocally(term, remoteUrl, meta = {}) {
  const res = await fetch(remoteUrl); if (!res.ok) throw new Error('image download failed');
  const blob = await res.blob();
  await dbPut('images', { key: term + '|' + remoteUrl, term, url: remoteUrl, blob, savedAt: Date.now(), ...meta });
  return blob;
}
export async function getMainImageUrl(entry) {
  if (!entry?.mainImage) return null;
  const row = await dbGet('images', entry.term + '|' + entry.mainImage.url);
  if (row?.blob) return URL.createObjectURL(row.blob);
  return navigator.onLine !== false ? entry.mainImage.url : null;
}
export async function getSavedImageBlobUrl(term, url) {
  const row = await dbGet('images', term + '|' + url); return row?.blob ? URL.createObjectURL(row.blob) : null;
}

/* ---- picture-quiz distractors: a few concrete nouns whose photos are saved locally once, so picture questions work for a single word and offline ---- */
const CONCRETE = ['table', 'bridge', 'mountain', 'window', 'river', 'forest', 'market', 'village'];
export async function getDistractorImages(n, exclude = []) {
  const { kvGet, kvSet } = await import('../js/store.js');
  const cache = (await kvGet('distractorImages')) || {}; const out = [];
  for (const w of CONCRETE.filter((x) => !exclude.includes(x))) {
    if (out.length >= n) break;
    let url = cache[w] && (await getSavedImageBlobUrl(w, cache[w]));
    if (!url && navigator.onLine !== false) {
      try { const f = await providers.wikimedia.main(w); if (f) { await saveImageLocally(w, f.url, { distractor: true }); cache[w] = f.url; await kvSet('distractorImages', cache); url = await getSavedImageBlobUrl(w, f.url); } } catch { /* skip */ }
    }
    if (url) out.push({ term: w, url });
  }
  return out;
}
