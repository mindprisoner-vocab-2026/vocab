// AI image generation behind a service layer. NO key in the browser.
// Disabled until you deploy a proxy (see server/proxy-example/worker.js) and paste its URL in Settings.
// Contract: POST {proxy}/ai-image  body {"prompt": "..."}  ->  {"image": "https://..." | "data:image/png;base64,..."}
import { getSettings } from '../js/store.js';
import { requireOnline } from './network.js';
import { fetchJson } from './config.js';

export async function isAiEnabled() { return !!(await getSettings()).aiProxyUrl; }
export async function generateAiImage(prompt) {
  requireOnline('AI image generation');
  const { aiProxyUrl } = await getSettings();
  if (!aiProxyUrl) return { ok: false, message: 'AI image generation is optional and not enabled yet. Connect your own secure proxy in Settings to turn it on. Everything else keeps working.' };
  try {
    const json = await fetchJson(aiProxyUrl.replace(/\/$/, '') + '/ai-image', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prompt }), timeout: 60000 });
    if (!json.image) throw new Error('empty');
    return { ok: true, image: json.image };
  } catch { return { ok: false, message: 'The AI image service did not respond. Please try again later.' }; }
}
