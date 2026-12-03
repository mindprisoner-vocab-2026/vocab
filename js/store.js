// Domain logic on top of IndexedDB: lists, learning states, notes, settings, activity, stats, backup.
import { dbGet, dbAll, dbPut, dbDelete, dbClear, storeNames } from './db.js';
import { uid, todayKey, normalizeTerm } from './utils.js';

export const bus = new EventTarget();
export const notifyChange = () => bus.dispatchEvent(new Event('change'));

/* ---------- settings ---------- */
export const DEFAULT_SETTINGS = {
  accent: 'us', learnThreshold: 3, theme: 'auto', photoProxyUrl: '', aiProxyUrl: '',
  reviewSchedules: [], notifications: false, dailyGoalWords: 5,
};
let settingsCache = null;
export async function getSettings() {
  if (!settingsCache) { const row = await dbGet('kv', 'settings'); settingsCache = { ...DEFAULT_SETTINGS, ...(row?.value || {}) }; }
  return settingsCache;
}
export async function saveSettings(patch) {
  const s = { ...(await getSettings()), ...patch };
  settingsCache = s; await dbPut('kv', { key: 'settings', value: s }); notifyChange(); return s;
}
export const kvGet = async (key) => (await dbGet('kv', key))?.value;
export const kvSet = (key, value) => dbPut('kv', { key, value });

/* ---------- words (cached dictionary entries) ---------- */
export const getWord = (term) => dbGet('words', normalizeTerm(term));
export const saveWord = (entry) => dbPut('words', entry);
export const getAllWords = () => dbAll('words');

/* ---------- lists ---------- */
export const getLists = async () => (await dbAll('lists')).sort((a, b) => a.createdAt - b.createdAt);
export async function createList(name) {
  name = String(name || '').trim();
  if (!name) throw new Error('Please enter a list name.');
  const list = { id: uid(), name, terms: [], createdAt: Date.now() };
  await dbPut('lists', list); notifyChange(); return list;
}
export async function renameList(id, name) {
  const l = await dbGet('lists', id); name = String(name || '').trim();
  if (!l || !name) return; l.name = name; await dbPut('lists', l); notifyChange();
}
export async function deleteList(id) { await dbDelete('lists', id); notifyChange(); }
export async function addTermsToList(id, terms) {
  const l = await dbGet('lists', id); if (!l) return 0; let added = 0;
  for (const raw of terms) {
    const t = normalizeTerm(raw); if (!t) continue;
    if (!l.terms.includes(t)) { l.terms.push(t); added++; }
    await ensureState(t);
  }
  await dbPut('lists', l);
  if (added) await logActivity(0, added);
  notifyChange(); return added;
}
export async function removeTermFromList(id, term) {
  const l = await dbGet('lists', id); if (!l) return;
  l.terms = l.terms.filter((t) => t !== term); await dbPut('lists', l); notifyChange();
}
export async function listsContaining(term) { return (await getLists()).filter((l) => l.terms.includes(term)); }
export async function termsOfLists(ids) {
  const lists = await getLists(); const set = new Set();
  for (const l of lists) if (!ids || ids.includes(l.id)) l.terms.forEach((t) => set.add(t));
  return [...set];
}

/* ---------- learning state ---------- */
export async function ensureState(term) {
  let s = await dbGet('states', term);
  if (!s) { s = { term, status: 'learning', streak: 0, right: 0, wrong: 0, addedAt: Date.now(), lastReviewed: 0, learnedAt: 0 }; await dbPut('states', s); }
  return s;
}
export const getState = (term) => dbGet('states', term);
export const getAllStates = () => dbAll('states');
export async function setStatus(term, status) {
  const s = await ensureState(term); s.status = status; s.streak = 0;
  s.learnedAt = status === 'learned' ? Date.now() : 0;
  await dbPut('states', s); notifyChange(); return s;
}
// Called after every quiz/review answer. Learning -> Learned after N correct in a row; a miss on a Learned word moves it back.
export async function recordAnswer(term, correct) {
  const settings = await getSettings(); const s = await ensureState(term);
  s.lastReviewed = Date.now();
  if (correct) { s.right++; s.streak++; if (s.status === 'learning' && s.streak >= settings.learnThreshold) { s.status = 'learned'; s.learnedAt = Date.now(); s.streak = 0; } }
  else { s.wrong++; s.streak = 0; if (s.status === 'learned') { s.status = 'learning'; s.learnedAt = 0; } }
  await dbPut('states', s); return s;
}

/* ---------- notes ---------- */
export const getNote = async (term) => (await dbGet('notes', term))?.text || '';
export async function saveNote(term, text) {
  if (!text.trim()) await dbDelete('notes', term); else await dbPut('notes', { term, text, updatedAt: Date.now() });
}

/* ---------- activity / streak ---------- */
export async function logActivity(seconds = 0, events = 1) {
  const day = todayKey(); const a = (await dbGet('activity', day)) || { day, seconds: 0, events: 0 };
  a.seconds += seconds; a.events += events; await dbPut('activity', a);
}
export async function saveResult(r) { await dbPut('results', { ts: Date.now(), ...r }); await logActivity(r.durationSec || 0, 1); notifyChange(); }

export function computeStreak(activityDays) {
  const set = new Set(activityDays); let d = new Date(); let n = 0;
  if (!set.has(todayKey(d))) d.setDate(d.getDate() - 1); // today not yet done: streak still alive from yesterday
  while (set.has(todayKey(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
export async function getCounts() {
  const [lists, states] = await Promise.all([getLists(), getAllStates()]);
  const inList = new Set(lists.flatMap((l) => l.terms)); const byTerm = new Map(states.map((s) => [s.term, s]));
  let learning = 0, learned = 0;
  for (const t of inList) (byTerm.get(t)?.status === 'learned') ? learned++ : learning++;
  const perList = lists.map((l) => ({ id: l.id, name: l.name, count: l.terms.length,
    learned: l.terms.filter((t) => byTerm.get(t)?.status === 'learned').length,
    learning: l.terms.filter((t) => byTerm.get(t)?.status !== 'learned').length }));
  return { learning, learned, perList };
}
export async function getStats() {
  const [counts, results, activity, states] = await Promise.all([getCounts(), dbAll('results'), dbAll('activity'), getAllStates()]);
  const quizzes = results.filter((r) => r.kind === 'quiz'); const reviews = results.filter((r) => r.kind === 'review');
  const tot = results.reduce((a, r) => a + (r.total || 0), 0); const ok = results.reduce((a, r) => a + (r.correct || 0), 0);
  const byDay = {}; for (const s of states) if (s.status === 'learned' && s.learnedAt) { const k = todayKey(new Date(s.learnedAt)); byDay[k] = (byDay[k] || 0) + 1; }
  return { ...counts, quizzes: quizzes.length, reviews: reviews.length, accuracy: tot ? Math.round((ok / tot) * 100) : 0,
    streak: computeStreak(activity.filter((a) => a.events > 0).map((a) => a.day)),
    studySeconds: activity.reduce((a, d) => a + d.seconds, 0), results, activity, learnedByDay: byDay };
}

/* ---------- backup / restore ---------- */
export async function exportAll() {
  const data = { app: 'vocab-app', version: 1, exportedAt: new Date().toISOString(), stores: {} };
  for (const name of storeNames()) {
    if (name === 'images') {
      // images are blobs: store as data URLs so the JSON is self-contained
      const rows = await dbAll('images'); data.stores.images = await Promise.all(rows.map(async (r) => ({ ...r, blob: r.blob ? await blobToDataUrl(r.blob) : null })));
    } else data.stores[name] = await dbAll(name);
  }
  return JSON.stringify(data);
}
export function validateBackup(obj) {
  if (!obj || obj.app !== 'vocab-app' || typeof obj.stores !== 'object') throw new Error('This file is not a valid Vocabulary App backup.');
  for (const k of ['words', 'lists', 'states']) if (!Array.isArray(obj.stores[k])) throw new Error('Backup is missing the "' + k + '" section.');
  return { words: obj.stores.words.length, lists: obj.stores.lists.length, results: (obj.stores.results || []).length };
}
export async function importAll(obj) {
  validateBackup(obj);
  for (const name of storeNames()) {
    await dbClear(name);
    for (const row of obj.stores[name] || []) {
      if (name === 'images' && row.blob) row.blob = await (await fetch(row.blob)).blob();
      await dbPut(name, row);
    }
  }
  settingsCache = null; notifyChange();
}
export async function resetAll() { for (const n of storeNames()) await dbClear(n); settingsCache = null; notifyChange(); }
export const blobToDataUrl = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
