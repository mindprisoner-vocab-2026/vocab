import { icon, dot } from '../../components/icons.js';
import { h } from '../dom.js';
import { getStats } from '../store.js';
import { fmtDuration, todayKey } from '../utils.js';
import { barChart } from '../../components/charts.js';

export async function render(host) {
  const st = await getStats(); const days = []; for (let i = 13; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); days.push(d); }
  const labels = days.map((d) => `${d.getDate()}/${d.getMonth() + 1}`); const keys = days.map((d) => todayKey(d));
  let running = Object.entries(st.learnedByDay).filter(([k]) => k < keys[0]).reduce((a, [, n]) => a + n, 0);
  const cumulative = keys.map((k) => (running += st.learnedByDay[k] || 0));
  const study = keys.map((k) => Math.round(((st.activity.find((a) => a.day === k)?.seconds) || 0) / 60));
  const quizzes = st.results.slice(-12); const stat = (icon, n, l) => h('div', { class: 'card stat' }, h('div', { class: 'stat-icon', 'aria-hidden': 'true' }, icon), h('div', { class: 'stat-n' }, n), h('div', { class: 'muted' }, l));
  host.append(h('h1', {}, [icon('chart'), 'My Progress']),
    h('div', { class: 'stats-grid big' }, stat(dot('learned'), st.learned, 'Words Learned'), stat(dot('learning'), st.learning, 'Words Learning'), stat(icon('quiz'), st.quizzes, 'Quizzes Completed'), stat(icon('check'), st.accuracy + '%', 'Accuracy'),
      stat(icon('flame'), st.streak, 'Current Streak (days)'), stat(icon('refresh'), st.reviews, 'Review Sessions'), stat(icon('clock'), fmtDuration(st.studySeconds), 'Total Study Time')),
    h('section', { class: 'card' }, h('h2', {}, 'Words Learned Over Time'), barChart({ labels, values: cumulative, title: 'Words learned over time', line: true, color: '#22a06b' })),
    h('section', { class: 'card' }, h('h2', {}, 'Quiz Accuracy'), quizzes.length ? barChart({ labels: quizzes.map((_, i) => '#' + (i + 1)), values: quizzes.map((r) => (r.total ? Math.round((r.correct / r.total) * 100) : 0)), title: 'Quiz accuracy', unit: '%', max: 100 }) : h('p', { class: 'muted' }, 'Finish a quiz or review to see your accuracy here.')),
    h('section', { class: 'card' }, h('h2', {}, 'Study Time (minutes per day)'), barChart({ labels, values: study, title: 'Study time in minutes', color: '#f59f00' })));
}
