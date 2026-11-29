import { SECTIONS } from '../config.js';
import { go } from '../router.js';
import { getState } from '../data/store.js';
import { mondaiStats } from '../data/catalog.js';
import { t } from '../i18n/index.js';
import { el, header, card, pill, button, progressBar } from './components.js';

function circled(num) {
  return num > 20 ? String(num) : String.fromCharCode(0x2460 + num - 1);
}

export async function renderHome(route, levels) {
  const state = getState();
  const level = state.level;
  const stats = await mondaiStats(state);
  const levelEntry = levels[level];
  const root = el('div', { class: 'page' });

  root.append(header(t('home.title'), t('home.subtitle')));
  root.append(
    el('div', { class: 'toolbar' }, [
      button(t('home.shuffle'), () => go(`/drill/${level}/all?mode=shuffle`), 'btn btn-primary'),
    ]),
  );

  for (const section of SECTIONS) {
    const list = levelEntry.mondais.filter((m) => m.section === section);
    if (!list.length) continue;

    root.append(
      el('h2', { class: 'section-heading' }, [
        t(`section.${section}`),
        el('span', { class: 'muted small', text: ` ${list.length}` }),
      ]),
    );

    for (const info of list) {
      const s = stats[level][info.mondai_id] || { answered: 0, total: 0, mistakes: 0 };
      const ratio = s.total ? s.answered / s.total : 0;
      const isListening = info.section === 'listening';
      const practiceTarget = isListening
        ? `/listening/${level}?mondai=${info.mondai_id}`
        : `/drill/${level}/${info.mondai_id}`;
      const reviewButton = !isListening && s.mistakes
        ? button(`${t('home.review')} ${s.mistakes}`, () =>
            go(`/drill/${level}/${info.mondai_id}?mode=mistakes`), 'btn btn-small btn-outline',
          )
        : null;

      root.append(
        card('mondai-card', [
          el('div', { class: 'mondai-head' }, [
            el('span', { class: 'mondai-num', text: circled(info.mondai_num) }),
            el('strong', { text: info.name_jp }),
            el('span', { class: 'spacer' }),
            pill(`${s.answered}/${s.total}`, s.total > 0 && s.answered === s.total ? 'done' : ''),
          ]),
          el('p', { class: 'muted small desc', text: info.name_vi }),
          progressBar(ratio),
          el('div', { class: 'card-actions' }, [
            button(isListening ? t('listening.fullTest') : t('home.practice'), () => go(practiceTarget), 'btn btn-primary btn-small'),
            reviewButton,
          ]),
        ]),
      );
    }
  }

  root.append(el('p', { class: 'footnote muted small', text: t('home.contentNote') }));
  return root;
}
