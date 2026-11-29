import { LEVELS } from '../config.js';
import { go } from '../router.js';
import { getMondaiIndex, mondaiStats, findMondai } from '../data/catalog.js';
import { getState, clearBookmarks } from '../data/store.js';
import { t } from '../i18n/index.js';
import { el, button, card, pill, header, progressBar, emptyState } from './components.js';

export async function renderProgress(route, levels) {
  const state = getState();
  const stats = await mondaiStats(state);
  const index = await getMondaiIndex();

  const historyValues = Object.values(state.history);
  const answered = historyValues.length;
  const correct = historyValues.filter((entry) => entry.c === 1).length;
  const mistakes = historyValues.filter((entry) => entry.c === 0).length;
  const accuracy = answered ? Math.round((correct / answered) * 100) : 0;

  const root = el('div', { class: 'page' });
  root.append(header(t('progress.title')));

  const tabs = ['overview', 'mistakes', 'bookmarked'];
  let active = 'overview';
  const tabBar = el('div', { class: 'tabs' });
  const content = el('div', { class: 'tab-content' });

  function locate(questionId) {
    for (const level of LEVELS) {
      for (const [mondaiId, ids] of Object.entries(index[level] || {})) {
        if (ids.includes(questionId)) return { level, mondaiId };
      }
    }
    return null;
  }

  function renderTab() {
    tabBar.replaceChildren(
      ...tabs.map((tab) =>
        button(t(`progress.${tab}`), () => {
          active = tab;
          renderTab();
        }, `tab ${active === tab ? 'active' : ''}`),
      ),
    );

    if (active === 'overview') {
      const rows = [];
      for (const level of LEVELS) {
        const items = levels[level].mondais.filter((m) => stats[level][m.mondai_id]?.answered > 0);
        if (!items.length) continue;
        rows.push(el('h3', { class: 'section-heading', text: level }));
        for (const info of items) {
          const s = stats[level][info.mondai_id];
          rows.push(
            el('div', { class: 'mondai-row' }, [
              el('div', { class: 'row between' }, [
                el('span', { text: info.name_jp }),
                el('span', { class: 'muted small', text: `${s.answered}/${s.total} · ${Math.round((s.correct / s.answered) * 100)}%` }),
              ]),
              progressBar(s.answered / s.total),
            ]),
          );
        }
      }

      content.replaceChildren(
        card('stats-card', [
          el('div', { class: 'result-grid' }, [
            el('div', [el('span', { class: 'muted small', text: t('progress.answered') }), el('strong', { text: String(answered) })]),
            el('div', [el('span', { class: 'muted small', text: t('progress.correct') }), el('strong', { text: String(correct) })]),
            el('div', [el('span', { class: 'muted small', text: t('progress.accuracy') }), el('strong', { text: `${accuracy}%` })]),
            el('div', [el('span', { class: 'muted small', text: t('progress.mistakes') }), el('strong', { text: String(mistakes) })]),
          ]),
        ]),
        card('review-shortcut', [
          el('strong', { text: t('progress.mistakes') }),
          el('p', { class: 'muted small', text: `${mistakes}` }),
          button(t('progress.reviewType'), () => go(`/drill/${state.level}/all?mode=mistakes`), 'btn btn-small btn-primary'),
        ]),
        ...rows,
      );
      return;
    }

    if (active === 'mistakes') {
      const items = [];
      for (const level of LEVELS) {
        for (const info of levels[level].mondais) {
          const s = stats[level][info.mondai_id];
          if (!s?.mistakes) continue;
          items.push(
            card('mistake-row', [
              el('div', {}, [
                el('div', { class: 'row wrap' }, [pill(level), el('strong', { text: info.name_jp })]),
                el('p', { class: 'muted small', text: `${s.mistakes} ${t('progress.mistakes')}` }),
              ]),
              button(t('progress.reviewType'), () => go(`/drill/${level}/${info.mondai_id}?mode=mistakes`), 'btn btn-small btn-outline'),
            ]),
          );
        }
      }
      content.replaceChildren(...(items.length ? items : [emptyState(t('progress.noMistakes'))]));
      return;
    }

    const items = state.bookmarks.map((id) => {
      const found = locate(id);
      const info = found ? findMondai(levels, found.level, found.mondaiId) : null;
      return card('bookmark-row', [
        el('div', {}, [
          el('div', { class: 'row wrap' }, [found ? pill(found.level) : null, el('strong', { text: info?.name_jp || id })]),
          el('p', { class: 'muted small mono', text: id }),
        ]),
        found
          ? button(t('progress.practiceType'), () => go(`/drill/${found.level}/${found.mondaiId}`), 'btn btn-small btn-outline')
          : null,
      ]);
    });
    content.replaceChildren(
      ...(items.length ? items : [emptyState(t('progress.noBookmarks'))]),
      state.bookmarks.length
        ? button(t('progress.clearBookmarks'), () => {
            if (window.confirm(t('progress.clearBookmarks') + '?')) {
              clearBookmarks();
              renderTab();
            }
          }, 'btn btn-small btn-ghost')
        : null,
    );
  }

  root.append(tabBar, content);
  renderTab();
  return root;
}
