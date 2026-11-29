import { parseRoute, go, routePath } from './router.js';
import { getCatalog } from './data/catalog.js';
import { getState, patchState } from './data/store.js';
import { initLang, setLang, getLang, t, LANGUAGES } from './i18n/index.js';
import { runCleanup } from './lifecycle.js';
import { loadingView, errorView, el } from './ui/components.js';
import { renderHome } from './ui/home.js';
import { renderDrill } from './ui/drill.js';
import { renderListening } from './ui/listening.js';
import { renderExams } from './ui/exams.js';
import { renderExam } from './ui/exam.js';
import { renderProgress } from './ui/progress.js';
import { renderSettings } from './ui/settings.js';

const app = document.getElementById('app');
const views = {
  home: renderHome,
  drill: renderDrill,
  listening: renderListening,
  exams: renderExams,
  exam: renderExam,
  progress: renderProgress,
  settings: renderSettings,
};

let renderToken = 0;

function notFound() {
  return el('div', { class: 'state-view' }, [
    el('p', { text: '404' }),
    el('button', { class: 'btn', text: t('drill.backHome'), onClick: () => go('/') }),
  ]);
}

function navFor(route) {
  if (route.name === 'drill' || route.name === 'home') return 'study';
  if (route.name === 'exams' || route.name === 'exam' || route.name === 'listening') return 'exams';
  return route.name;
}

function applyFontScale() {
  const scale = getState().fontScale || 1;
  document.documentElement.style.setProperty('--font-scale', String(scale));
  const btn = document.getElementById('font-btn');
  if (btn) btn.textContent = scale === 1 ? 'A' : 'A+';
  if (btn) btn.setAttribute('aria-label', `${t('settings.font')} ${scale}`);
}

function updateChrome(route) {
  document.querySelectorAll('.level-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.level === getState().level);
  });
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.nav === navFor(route));
  });
  const langBtn = document.getElementById('lang-btn');
  if (langBtn) langBtn.textContent = getLang().toUpperCase();
  document.querySelectorAll('[data-i18n]').forEach((node) => {
    node.textContent = t(node.dataset.i18n);
  });
  applyFontScale();
  document.title = `JLPT Dojo · ${getState().level}`;
}

async function render() {
  const token = ++renderToken;
  runCleanup();

  const route = parseRoute();
  app.replaceChildren(loadingView());

  try {
    const levels = await getCatalog();
    if (token !== renderToken) return;

    const view = views[route.name] || notFound;
    const node = await view(route, levels);
    if (token !== renderToken) return;

    app.replaceChildren(node);
    updateChrome(route);
    window.scrollTo({ top: 0, behavior: 'instant' });
  } catch (error) {
    if (token !== renderToken) return;
    console.error('render failed', error);
    app.replaceChildren(errorView(error, () => render()));
  }
}

function setupChrome() {
  document.getElementById('level-switch').addEventListener('click', (event) => {
    const btn = event.target.closest('.level-btn');
    if (!btn) return;
    patchState({ level: btn.dataset.level });
    const route = parseRoute();
    if (route.level) go(routePath({ ...route, level: btn.dataset.level }));
    else render();
  });

  document.getElementById('lang-btn').addEventListener('click', () => {
    const codes = LANGUAGES.map(([code]) => code);
    const next = codes[(codes.indexOf(getLang()) + 1) % codes.length];
    setLang(next);
  });

  document.getElementById('font-btn').addEventListener('click', () => {
    const steps = [1, 1.15, 1.3];
    const current = getState().fontScale || 1;
    const next = steps[(steps.indexOf(current) + 1) % steps.length];
    patchState({ fontScale: next });
    applyFontScale();
  });

  document.querySelector('.bottom-nav').addEventListener('click', (event) => {
    const btn = event.target.closest('.nav-item');
    if (!btn) return;
    const level = getState().level;
    const targets = {
      study: '/',
      exams: `/exams/${level}`,
      progress: '/progress',
      settings: '/settings',
    };
    go(targets[btn.dataset.nav] || '/');
  });

  window.addEventListener('hashchange', render);
  window.addEventListener('jlpt:langchange', render);
  window.addEventListener('jlpt:refresh', render);
}

initLang();
setupChrome();
render();
