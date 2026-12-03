import { icon } from '../../components/icons.js';
import { h, clear, spinner, notice } from '../dom.js';
import { recognizeImage } from '../../services/ocrService.js';
import { lookupWord } from '../../services/dictionaryService.js';
import { openAddToList } from '../../components/addToList.js';
import { toast } from '../../components/toast.js';
import { isOnline } from '../../services/network.js';
import { normalizeTerm } from '../utils.js';
import { speak } from '../../services/speechService.js';
import { getSettings } from '../store.js';

const STOP = new Set(['the', 'a', 'an', 'and', 'or', 'of', 'to', 'in', 'is', 'it', 'on', 'at', 'for', 'be', 'as', 'by']);
export async function render(host) {
  const selected = new Set(); const textHost = h('div', { class: 'ocr-text', 'aria-label': 'Recognised text. Tap words to select them.' }); const status = h('div', {});
  const counter = h('strong', {}, '0'); let hideShort = false;
  const camera = h('input', { type: 'file', accept: 'image/*', capture: 'environment', class: 'visually-hidden', id: 'cam-input' });
  const gallery = h('input', { type: 'file', accept: 'image/*', class: 'visually-hidden', id: 'file-input' });
  const paste = h('textarea', { class: 'input', rows: 4, placeholder: 'Or paste / type text here…', 'aria-label': 'Paste text to pick words from' });
  const preview = h('img', { class: 'scan-preview', alt: 'Selected page', hidden: true });
  const chips = h('div', { class: 'sel-chips', 'aria-label': 'Selected words' });
  const drawChips = () => { clear(chips); const acc = accentNow; for (const w of selected) chips.append(h('span', { class: 'sel-chip' }, h('span', {}, w), h('button', { type: 'button', class: 'icon-btn small', 'aria-label': 'Listen to ' + w, onclick: () => { if (!speak(w, acc, {})) toast('Pronunciation is not available on this device.', 'info'); } }, icon('volume')), h('button', { type: 'button', class: 'icon-btn small', 'aria-label': 'Remove ' + w, onclick: () => { const t = textHost.querySelector(`.tok[data-w="${CSS.escape(w)}"]`); if (t) toggle(t, false); else { selected.delete(w); update(); } } }, icon('x')))); };
  let accentNow = 'us'; getSettings().then((st) => { accentNow = st.accent || 'us'; });
  const update = () => { counter.textContent = selected.size; addBtn.disabled = !selected.size; drawChips(); };
  const addBtn = h('button', { class: 'btn primary', disabled: true, onclick: async () => {
    const terms = [...selected]; openAddToList(terms, { onDone: () => { if (isOnline()) { toast('Downloading word details in the background…'); terms.reduce((p, t) => p.then(() => lookupWord(t).catch(() => {})), Promise.resolve()); } else toast('You are offline: details will download when you reconnect.', 'info'); } });
  } }, 'Add Selected Words');

  let dragMode = null, dragTok = null, dragMoved = false;
  const toggle = (tok, force) => { const w = tok.dataset.w; const on = force ?? !selected.has(w);
      textHost.querySelectorAll(`.tok[data-w="${CSS.escape(w)}"]`).forEach((t) => { t.classList.toggle('sel', on); t.setAttribute('aria-pressed', on); }); on ? selected.add(w) : selected.delete(w); update(); };
    textHost.addEventListener('click', (e) => { const t = e.target.closest('.tok'); if (t && dragMode === null) { toggle(t); openSheet(t.dataset.w, toggle, t); } });
    textHost.addEventListener('pointerdown', (e) => { const t = e.target.closest('.tok'); if (t && e.pointerType === 'mouse') { dragMode = !selected.has(t.dataset.w); dragTok = t; dragMoved = false; toggle(t, dragMode); e.preventDefault(); } });
    textHost.addEventListener('pointerover', (e) => { const t = e.target.closest('.tok'); if (t && dragMode !== null) { if (t !== dragTok) dragMoved = true; toggle(t, dragMode); } });
    window.addEventListener('pointerup', () => { if (dragTok && !dragMoved && textHost.isConnected) openSheet(dragTok.dataset.w, toggle, dragTok); dragTok = null; setTimeout(() => (dragMode = null), 0); });
  // Small action sheet for the last tapped word. It does not block more taps, so multi-select works as before.
  const sheet = h('div', { class: 'tok-sheet', hidden: true, role: 'region', 'aria-label': 'Word actions' });
  function closeSheet() { sheet.hidden = true; clear(sheet); }
  async function openSheet(w, toggle, tok) {
    clear(sheet); sheet.hidden = false; const on = selected.has(w); const info = h('div', { class: 'sheet-info muted small' });
    const accent = (await getSettings()).accent;
    sheet.append(h('div', { class: 'row between' }, h('strong', { class: 'sheet-word' }, w), h('button', { class: 'icon-btn', 'aria-label': 'Close word actions', onclick: closeSheet }, 'Close')),
      h('div', { class: 'row gap wrap' },
        h('button', { class: 'btn', onclick: () => { if (!speak(w, accent, {})) toast('Pronunciation is not available on this device.', 'info'); } }, 'Listen'),
        h('button', { class: 'btn', onclick: async () => {
          if (!isOnline()) { info.textContent = 'Look-up needs an internet connection.'; return; }
          info.textContent = 'Looking up…';
          try { const r = await lookupWord(w); const e = r.entry || r; const m = e.meanings?.[0]; info.textContent = ''; info.append(h('div', {}, (m?.pos ? m.pos + ': ' : '') + (m?.def_en || 'No definition found.')));
            if (m?.short_ar) info.append(h('div', { class: 'short-ar', dir: 'rtl', lang: 'ar' }, m.short_ar));
            info.append(h('a', { href: '#/word/' + encodeURIComponent(w) }, 'Open full word card')); } catch { info.textContent = 'Could not find this word.'; }
        } }, 'Look up'),
        h('button', { class: 'btn', onclick: () => { const ts = selected.size ? [...selected] : [w]; openAddToList(ts, { onDone: () => { if (isOnline()) ts.reduce((pr, t) => pr.then(() => lookupWord(t).catch(() => {})), Promise.resolve()); } }); } }, selected.size > 1 ? `Add ${selected.size} selected to list` : 'Add to list'),
        h('button', { class: 'btn' + (on ? ' primary' : ''), onclick: () => { toggle(tok); closeSheet(); } }, on ? 'Deselect' : 'Select')), info);
  }
  function showText(text) {
    clear(textHost); selected.clear(); clear(status); closeSheet();
    const lines = text.split(/\r?\n/); let any = false;
    for (const line of lines) {
      const p = h('p', { class: 'ocr-line' });
      for (const part of line.split(/(\s+)/)) {
        if (!part) continue;
        const clean = normalizeTerm(part.replace(/^[^\p{L}]+|[^\p{L}'-]+$/gu, ''));
        if (/^\s+$/.test(part) || !clean || !/\p{L}/u.test(clean)) { p.append(part); continue; }
        any = true;
        const tok = h('button', { type: 'button', class: 'tok', 'aria-pressed': 'false', 'data-w': clean, 'data-short': clean.length < 3 || STOP.has(clean) ? '1' : '' }, part);
        p.append(tok);
      }
      textHost.append(p);
    }
    tools.hidden = !any; if (!any) status.append(notice('No words found in that text.'));
    update();
  }
  const selectAll = () => textHost.querySelectorAll('.tok').forEach((t) => { if (!(hideShort && t.dataset.short)) { if (!selected.has(t.dataset.w)) { selected.add(t.dataset.w); } t.classList.add('sel'); t.setAttribute('aria-pressed', 'true'); } });
  const tools = h('div', { class: 'row gap wrap bar', hidden: true },
    h('button', { class: 'btn', onclick: () => { selectAll(); update(); } }, 'Select all'),
    h('button', { class: 'btn', onclick: () => { selected.clear(); textHost.querySelectorAll('.tok').forEach((t) => { t.classList.remove('sel'); t.setAttribute('aria-pressed', 'false'); }); update(); } }, 'Clear'),
    h('label', { class: 'check-inline' }, h('input', { type: 'checkbox', onchange: (e) => { hideShort = e.target.checked; textHost.classList.toggle('hide-short', hideShort); } }), 'Hide short / common words'),
    h('span', { class: 'muted' }, 'Selected: ', counter), h('button', { class: 'btn', onclick: async () => { for (const w of [...selected]) { speak(w, accentNow, {}); await new Promise((r) => setTimeout(r, 1800)); } } }, [icon('volume'), 'Listen to selected']), addBtn);

  async function handleFile(file) {
    if (!file) return; preview.src = URL.createObjectURL(file); preview.hidden = false; clear(status);
    const msg = h('span', {}, 'Reading text from the image...'); status.append(h('div', { class: 'loading', role: 'status' }, h('span', { class: 'spin' }), msg));
    try { const text = await recognizeImage(file, (s, p) => { msg.textContent = `Reading text… ${Math.round(p * 100)}%`; }); clear(status); if (!text.trim()) status.append(notice('No text was found. Try a sharper, well-lit photo.', 'warn')); else showText(text); }
    catch (e) { clear(status); status.append(notice(e.message, 'error')); }
  }
  camera.addEventListener('change', () => handleFile(camera.files[0])); gallery.addEventListener('change', () => handleFile(gallery.files[0]));
  host.append(h('h1', {}, [icon('camera'), 'Scan Words']), h('p', { class: 'muted' }, 'Take a photo of a page or choose an image. Then tap the words you want to learn.'),
    h('div', { class: 'row gap wrap' }, h('label', { class: 'btn primary', for: 'cam-input', tabindex: 0, role: 'button' }, [icon('camera'), 'Open Camera']), h('label', { class: 'btn', for: 'file-input', tabindex: 0, role: 'button' }, [icon('image'), 'Choose Image']), camera, gallery),
    !isOnline() ? notice('Text recognition needs to download its engine once. Connect to the internet first, or paste text below.', 'warn') : null, status, preview, tools, chips, textHost, sheet,
    h('details', { class: 'card' }, h('summary', {}, [icon('keyboard'), 'Paste or type text instead']), paste, h('button', { class: 'btn', onclick: () => showText(paste.value) }, 'Use this text')));
}
