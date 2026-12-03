import { h } from '../dom.js';
import { kvGet, getStats } from '../store.js';
import { parseTerms } from '../utils.js';

export function searchForm(initial = '') {
  const input = h('input', { id: 'search-input', class: 'input search-input', type: 'search', value: initial, placeholder: 'Search in English or Arabic... ابحث بالعربي', 'aria-label': 'Search for a word or phrase', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false' });
  const form = h('form', { class: 'search-form', role: 'search', onsubmit: (e) => { e.preventDefault(); const t = parseTerms(input.value); if (!t.length) { input.focus(); return; } location.hash = '#/search/' + encodeURIComponent(t.join(', ')); } },
    input, h('button', { class: 'btn primary big', type: 'submit' }, '🔍 Search'));
  return form;
}
const SUGGESTIONS = ['look after', 'take care of', 'make a decision', 'break the ice', 'give up', 'resilient', 'journey', 'borrow, lend, owe'];
export async function render(host) {
  const recent = (await kvGet('recent')) || []; const stats = await getStats();
  const nav = (href, label) => h('a', { class: 'btn big nav-btn', href }, label);
  host.append(
    h('section', { class: 'hero' }, h('h1', {}, 'Learn. Practice. Review. Remember.'),
      h('p', { class: 'muted' }, 'Search one word, several words separated by commas, or a phrase like “look after”. You can also type an Arabic word.'), searchForm(),
      h('div', { class: 'nav-grid' }, nav('#/scan', '📷 Scan Words'), nav('#/lists', '⭐ My Lists'), nav('#/quiz', '🧠 Quiz'), nav('#/review', '🔄 Review'), nav('#/progress', '📊 Progress'))),
    h('section', { class: 'card' }, h('h2', {}, '🔥 Today'), h('div', { class: 'row gap wrap' },
      h('span', { class: 'badge big' }, `Streak: ${stats.streak} day${stats.streak === 1 ? '' : 's'}`), h('a', { class: 'badge big due-badge', href: '#/review' }, `Due today: ${stats.due}`), h('span', { class: 'badge big' }, `Learning: ${stats.learning}`), h('span', { class: 'badge big' }, `Learned: ${stats.learned}`))),
    recent.length ? h('section', { class: 'card' }, h('h2', {}, 'Recent searches'), h('div', { class: 'row gap wrap' }, recent.slice(0, 10).map((t) => h('a', { class: 'badge link', href: '#/word/' + encodeURIComponent(t) }, t)))) : null,
    h('section', { class: 'card' }, h('h2', {}, 'Try these'), h('div', { class: 'row gap wrap' }, SUGGESTIONS.map((t) => h('a', { class: 'badge link', href: '#/search/' + encodeURIComponent(t) }, t)))),
    h('p', { class: 'muted small center' }, 'Tip: press “/” anywhere to jump to search.'));
}
