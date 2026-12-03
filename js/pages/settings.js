import { icon } from '../../components/icons.js';
import { h, notice } from '../dom.js';
import { getSettings, saveSettings, exportAll, importAll, validateBackup, resetAll } from '../store.js';
import { downloadText, todayKey } from '../utils.js';
import { confirmDialog } from '../../components/modal.js';
import { toast } from '../../components/toast.js';
import { applyTheme } from '../app.js';

export async function render(host) {
  const s = await getSettings(); const msg = h('div', {});
  const field = (label, key, ph) => { const i = h('input', { class: 'input', type: 'url', value: s[key], placeholder: ph, 'aria-label': label }); i.addEventListener('change', () => { saveSettings({ [key]: i.value.trim() }); toast('Saved.', 'success'); }); return h('label', {}, label, i); };
  const file = h('input', { type: 'file', accept: 'application/json,.json', class: 'visually-hidden', id: 'restore-input' });
  file.addEventListener('change', async () => {
    const f = file.files[0]; if (!f) return; h; msg.replaceChildren();
    try {
      const obj = JSON.parse(await f.text()); const info = validateBackup(obj);
      const ok = await confirmDialog('Replace all data?', `This will REPLACE everything on this device with the backup (${info.words} words, ${info.lists} lists, ${info.results} results). This cannot be undone.`, 'Replace data', true);
      if (!ok) return; await importAll(obj); applyTheme(); msg.append(notice([icon('check'), 'Backup restored.'], 'success')); toast('Backup restored.', 'success');
    } catch (e) { msg.append(notice(e.message?.startsWith('This file') || e.message?.startsWith('Backup') ? e.message : 'Could not read this file. Choose a JSON backup exported from this app.', 'error')); }
    file.value = '';
  });
  const theme = h('select', { class: 'input', 'aria-label': 'Theme', onchange: async (e) => { await saveSettings({ theme: e.target.value }); applyTheme(); } }, ['auto', 'light', 'dark'].map((t) => h('option', { value: t, selected: s.theme === t }, t[0].toUpperCase() + t.slice(1))));
  const thr = h('input', { class: 'input', type: 'number', min: 1, max: 10, value: s.learnThreshold, 'aria-label': 'Correct answers in a row to mark Learned', onchange: (e) => saveSettings({ learnThreshold: Math.max(1, +e.target.value || 3) }) });
  host.append(h('h1', {}, [icon('settings'), 'Settings & Backup']),
    h('section', { class: 'card' }, h('h2', {}, 'Appearance & learning'), h('label', {}, 'Theme', theme), h('label', {}, 'Correct answers in a row to mark a word Learned', thr)),
    h('section', { class: 'card' }, h('h2', {}, 'Backup / Restore'), h('p', { class: 'muted' }, 'Everything stays on this device. Export a JSON file to keep a copy or move to another device.'),
      h('div', { class: 'row gap wrap' }, h('button', { class: 'btn primary', onclick: async () => { downloadText(`vocab-backup-${todayKey()}.json`, await exportAll()); toast('Backup downloaded.', 'success'); } }, [icon('download'), 'Export backup (JSON)']),
        h('label', { class: 'btn', for: 'restore-input', role: 'button', tabindex: 0 }, [icon('upload'), 'Restore from JSON']), file), msg),
    h('section', { class: 'card' }, h('h2', {}, 'Optional online services'), h('p', { class: 'muted' }, 'The app works fully without these. Paste the URL of YOUR OWN proxy (it keeps API keys server-side). See README.'),
      field('Photo proxy URL (Unsplash)', 'photoProxyUrl', 'https://vocab-photos.beinglost2.workers.dev (default)'), field('AI image proxy URL', 'aiProxyUrl', 'https://your-proxy.example.workers.dev')),
    h('section', { class: 'card' }, h('h2', {}, 'Danger zone'), h('button', { class: 'btn danger-outline', onclick: async () => { if (await confirmDialog('Erase everything?', 'All lists, words, notes and statistics on this device will be deleted. Export a backup first if unsure.', 'Erase all', true)) { await resetAll(); toast('All data erased.'); } } }, [icon('trash'), 'Erase all data'])));
}
