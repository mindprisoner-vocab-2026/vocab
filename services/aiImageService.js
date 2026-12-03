// AI image generation behind a service layer. NO key in the browser.
// Disabled until you deploy a proxy (see server/proxy-example/worker.js) and paste its URL in Settings.
// Contract: POST {proxy}/ai-image  body {"prompt": "..."}  ->  {"image": "https://..." | "data:image/png;base64,..."}
import { getSettings } from '../js/store.js';
import { requireOnline } from './network.js';
import { fetchJson } from './config.js';

export async function isAiEnabled() { return true; }
// Keyless default: Pollinations (no account, no key). A keyed proxy in Settings, when set, takes priority. Returns {ok, image: url, blob}.
async function pollinations(prompt, signal, onStatus, tries = 0) {
  const url = 'https://image.pollinations.ai/prompt/' + encodeURIComponent(prompt) + '?width=640&height=640&nologo=true&model=flux&seed=' + (1 + Math.floor(Math.random() * 99999));
  const res = await fetch(url, { signal });
  if (res.status === 402 && tries < 2) { // free tier: 1 image per 45 s per device. Wait the time it asks for, then retry.
    let wait = 30; try { wait = +(((await res.json()).error?.message || '').match(/after (\d+)s/) || [])[1] || 30; } catch { /* default */ }
    for (let s = Math.min(wait, 50) + 1; s > 0; s--) { onStatus?.(`The free service allows one picture every 45 seconds. Waiting ${s}s…`); await new Promise((r) => setTimeout(r, 1000)); if (signal?.aborted) throw new Error('aborted'); }
    onStatus?.('Generating…'); return pollinations(prompt, signal, onStatus, tries + 1);
  }
  if (!res.ok) throw new Error('http ' + res.status);
  const blob = await res.blob(); if (!/^image\//.test(blob.type) || blob.size < 3000) throw new Error('bad image');
  return { ok: true, image: url, blob };
}
export async function generateAiImage(prompt, onStatus) {
  requireOnline('AI image generation');
  const { aiProxyUrl } = await getSettings();
  if (!aiProxyUrl) {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 130000);
    try { return await pollinations(prompt, ctl.signal, onStatus); }
    catch { return { ok: false, message: 'The free AI image service is busy or did not answer. Please try again in a moment.' }; }
    finally { clearTimeout(t); }
  }
  try {
    const json = await fetchJson(aiProxyUrl.replace(/\/$/, '') + '/ai-image', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prompt }), timeout: 60000 });
    if (!json.image) throw new Error('empty');
    return { ok: true, image: json.image };
  } catch { return { ok: false, message: 'The AI image service did not respond. Please try again later.' }; }
}
