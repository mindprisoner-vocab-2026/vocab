// Header theme button: one tap opens a small panel with the colour palettes and the Light/Dark/Auto mode.
import { h } from '../js/dom.js';
import { getSettings, saveSettings } from '../js/store.js';
export const PALETTES = [{ id: 'blue', label: 'Blue', c: '#2f5bd8', b: '#f6f7f9' }, {id:'ocean',label:'Ocean',c:'#0e7490',b:'#eef8fb',dc:'#4cc9e0',db:'#0a1a20'},{id:'forest',label:'Forest',c:'#2f7d4f',b:'#f0f8f2',dc:'#5fd08a',db:'#0d1a12'},{id:'sunset',label:'Sunset',c:'#c2410c',b:'#fcf5ef',dc:'#ff9a5c',db:'#1c130e'},{id:'rose',label:'Rose',c:'#be185d',b:'#fdf0f6',dc:'#f78fb8',db:'#1c0f16'},{id:'violet',label:'Violet',c:'#6d28d9',b:'#f5f2fd',dc:'#b197ff',db:'#150f22'},{id:'graphite',label:'Graphite',c:'#374151',b:'#f4f4f5',dc:'#d1d5db',db:'#111113'},];
export function mountThemePicker(applyTheme) {
  const bar = document.querySelector('.topbar'); const anchor = bar?.querySelector('a[href="#/settings"]'); if (!bar || !anchor || document.getElementById('theme-btn')) return;
  const dotEl = h('i', { class: 'theme-dot' });
  const btn = h('button', { id: 'theme-btn', type: 'button', class: 'icon-btn', 'aria-label': 'Change colour theme', 'aria-haspopup': 'true', 'aria-expanded': 'false' }, dotEl);
  const panel = h('div', { class: 'theme-pop', role: 'dialog', 'aria-label': 'Colour theme', hidden: true });
  const paint = () => { dotEl.style.background = getComputedStyle(document.documentElement).getPropertyValue('--primary').trim(); };
  async function draw() {
    const s = await getSettings(); const cur = s.palette || 'blue';
    panel.replaceChildren(h('div', { class: 'lbl' }, 'Colour theme'),
      h('div', { class: 'swatches' }, PALETTES.map((p) => h('button', { type: 'button', class: 'swatch', 'aria-pressed': cur === p.id, 'aria-label': p.label + ' theme', onclick: async () => { await saveSettings({ palette: p.id }); await applyTheme(); paint(); draw(); } }, h('i', { style: `background:linear-gradient(135deg,${p.c} 55%,${p.b} 55%)` }), p.label))),
      h('div', { class: 'seg', role: 'group', 'aria-label': 'Mode' }, ['auto', 'light', 'dark'].map((t) => h('button', { type: 'button', class: 'btn small', 'aria-pressed': s.theme === t, onclick: async () => { await saveSettings({ theme: t }); await applyTheme(); paint(); draw(); } }, t[0].toUpperCase() + t.slice(1)))));
  }
  const close = () => { panel.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
  btn.addEventListener('click', async (e) => { e.stopPropagation(); if (!panel.hidden) return close(); await draw(); panel.hidden = false; btn.setAttribute('aria-expanded', 'true'); });
  document.addEventListener('click', (e) => { if (!panel.hidden && !panel.contains(e.target) && e.target !== btn) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  anchor.before(btn); document.body.append(panel); paint(); setTimeout(paint, 600);
}
