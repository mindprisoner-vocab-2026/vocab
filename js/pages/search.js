import { h, spinner, notice, clear } from '../dom.js';
import { lookupWord } from '../../services/dictionaryService.js';
import { OfflineError, NotFoundError } from '../../services/network.js';
import { renderWordCard } from '../../components/wordCard.js';
import { searchForm } from './home.js';
import { parseTerms } from '../utils.js';
import { kvGet, kvSet } from '../store.js';
import { openAddToList } from '../../components/addToList.js';

export async function render(host, { arg }) {
  const terms = parseTerms(decodeURIComponent(arg || ''));
  host.append(searchForm(terms.join(', ')));
  if (!terms.length) { host.append(notice('Type a word or phrase to start.')); return; }
  const grid = h('div', { class: 'cards-grid' + (terms.length === 1 ? ' single' : '') });
  const found = [];
  host.append(terms.length > 1 ? h('div', { class: 'row gap wrap bar' }, h('span', { class: 'muted' }, `${terms.length} words`), h('button', { class: 'btn', onclick: () => found.length && openAddToList(found) }, '⭐ Add all to List')) : null, grid);
  const slots = terms.map(() => { const s = h('div', { class: 'card' }); grid.append(s); return s; });

  async function searchOne(t, i) {
    const slot = slots[i]; clear(slot);
    const label = h('span', {}, terms.length > 1 ? `Searching “${t}”...` : 'Searching...');
    slot.append(h('div', { class: 'loading', role: 'status', 'aria-live': 'polite' }, h('span', { class: 'spin', 'aria-hidden': 'true' }), label));
    const t1 = setTimeout(() => (label.textContent = 'Loading meanings...'), 1500);
    const t2 = setTimeout(() => (label.textContent = 'Still working. Your connection looks slow...'), 6000);
    try {
      const { entry, enrich } = await lookupWord(t);
      clearTimeout(t1); clearTimeout(t2);
      if (!found.includes(entry.term)) found.push(entry.term);
      slot.replaceWith(renderWordCard(entry, { enrich })); slots[i] = grid.children[i];
    } catch (e) {
      clearTimeout(t1); clearTimeout(t2); console.error('[search]', t, e); clear(slot);
      const kind = e instanceof OfflineError ? 'warn' : (e instanceof NotFoundError ? 'info' : 'error');
      slot.append(h('h3', {}, t), notice(e.message || 'Something went wrong while searching.', kind));
      if (e instanceof NotFoundError) slot.append(h('p', { class: 'muted small' }, 'Check the spelling, or try the base form of the word.'));
      else slot.append(h('button', { class: 'btn primary', onclick: () => searchOne(t, i) }, '↻ Try again'));
    }
  }
  await Promise.all(terms.map((t, i) => searchOne(t, i)));
  if (found.length) { const recent = ((await kvGet('recent')) || []).filter((r) => !found.includes(r)); await kvSet('recent', [...found, ...recent].slice(0, 20)); }
}
