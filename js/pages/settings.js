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
  const PAL = [{ id: 'blue', label: 'Blue', c: '#2f5bd8', b: '#f6f7f9' }, {id:'ocean',label:'Ocean',c:'#0e7490',b:'#eef8fb',dc:'#4cc9e0',db:'#0a1a20'},{id:'forest',label:'Forest',c:'#2f7d4f',b:'#f0f8f2',dc:'#5fd08a',db:'#0d1a12'},{id:'sunset',label:'Sunset',c:'#c2410c',b:'#fcf5ef',dc:'#ff9a5c',db:'#1c130e'},{id:'rose',label:'Rose',c:'#be185d',b:'#fdf0f6',dc:'#f78fb8',db:'#1c0f16'},{id:'violet',label:'Violet',c:'#6d28d9',b:'#f5f2fd',dc:'#b197ff',db:'#150f22'},{id:'graphite',label:'Graphite',c:'#374151',b:'#f4f4f5',dc:'#d1d5db',db:'#111113'},];
  const swatches = h('div', { class: 'swatches', role: 'group', 'aria-label': 'Colour theme' });
  const drawSw = (cur) => { swatches.replaceChildren(...PAL.map((p) => h('button', { type: 'button', class: 'swatch', 'aria-pressed': cur === p.id, 'aria-label': p.label + ' theme', onclick: async () => { await saveSettings({ palette: p.id }); await applyTheme(); drawSw(p.id); } }, h('i', { style: `background:linear-gradient(135deg,${p.c} 55%,${p.b} 55%)` }), p.label))); };
  drawSw(s.palette || 'blue');
  const theme = h('select', { class: 'input', 'aria-label': 'Theme', onchange: async (e) => { await saveSettings({ theme: e.target.value }); applyTheme(); } }, ['auto', 'light', 'dark'].map((t) => h('option', { value: t, selected: s.theme === t }, t[0].toUpperCase() + t.slice(1))));
  const thr = h('input', { class: 'input', type: 'number', min: 1, max: 10, value: s.learnThreshold, 'aria-label': 'Correct answers in a row to mark Learned', onchange: (e) => saveSettings({ learnThreshold: Math.max(1, +e.target.value || 3) }) });
  const wc = s.wotd || { on: false, time: '09:00' }; const wmsg = h('p', { class: 'muted small', role: 'status' });
  const wTime = h('input', { class: 'input', type: 'time', value: wc.time || '09:00', 'aria-label': 'Notification time', onchange: async (e) => { const cur = (await getSettings()).wotd || {}; await saveSettings({ wotd: { ...cur, time: e.target.value || '09:00', lastFired: '' } }); } });
  const wOn = h('input', { type: 'checkbox', checked: !!wc.on, 'aria-label': 'Daily word notification', onchange: async (e) => {
    const cur = (await getSettings()).wotd || {}; let on = e.target.checked; wmsg.textContent = '';
    if (on) {
      if (!('Notification' in window)) { wmsg.textContent = 'This browser has no notifications. You will still see the word on the home page.'; }
      else if (Notification.permission === 'default') { try { await Notification.requestPermission(); } catch { /* ignore */ } }
      if ('Notification' in window && Notification.permission === 'denied') { wmsg.textContent = 'Notifications are blocked in the browser settings. A banner will show inside the app instead.'; }
    }
    await saveSettings({ wotd: { ...cur, on, time: wTime.value || '09:00', lastFired: '' } });
  } });
  const wotdRow = h('div', {}, h('label', { class: 'row gap' }, wOn, ' Notify me every day at ', wTime), wmsg);
  host.append(h('h1', {}, [icon('settings'), 'Settings & Backup']),
    h('section', { class: 'card' }, h('h2', {}, 'Appearance & learning'), h('label', {}, 'Mode', theme), h('div', { class: 'lbl' }, 'Colour theme'), swatches, h('label', {}, 'Correct answers in a row to mark a word Learned', thr)),
    h('section', { class: 'card' }, h('h2', {}, [icon('bell'), 'Word of the day']), h('p', { class: 'muted' }, 'One word from your lists every day, on the home page. You can also get a notification (it appears when the app is open or running in the background on your phone).'), wotdRow),
    h('section', { class: 'card' }, h('h2', {}, 'Backup / Restore'), h('p', { class: 'muted' }, 'Everything stays on this device. Export a JSON file to keep a copy or move to another device.'),
      h('div', { class: 'row gap wrap' }, h('button', { class: 'btn primary', onclick: async () => { downloadText(`vocab-backup-${todayKey()}.json`, await exportAll()); toast('Backup downloaded.', 'success'); } }, [icon('download'), 'Export backup (JSON)']),
        h('label', { class: 'btn', for: 'restore-input', role: 'button', tabindex: 0 }, [icon('upload'), 'Restore from JSON']), file), msg),
    h('section', { class: 'card' }, h('h2', {}, 'Optional online services'), h('p', { class: 'muted' }, 'The app works fully without these. Paste the URL of YOUR OWN proxy (it keeps API keys server-side). See README.'),
      field('Photo proxy URL (Unsplash)', 'photoProxyUrl', 'https://vocab-photos.beinglost2.workers.dev (default)'), field('AI image proxy URL', 'aiProxyUrl', 'https://your-proxy.example.workers.dev')),
    h('section', { class: 'card' }, h('h2', {}, 'Danger zone'), h('button', { class: 'btn danger-outline', onclick: async () => { if (await confirmDialog('Erase everything?', 'All lists, words, notes and statistics on this device will be deleted. Export a backup first if unsure.', 'Erase all', true)) { await resetAll(); toast('All data erased.'); } } }, [icon('trash'), 'Erase all data'])));
}
