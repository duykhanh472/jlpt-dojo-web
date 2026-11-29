import { LEVELS } from '../config.js';
import { getState, resetAll, patchState } from '../data/store.js';
import { setLang, t, LANGUAGES, getLang } from '../i18n/index.js';
import { removeAudio } from '../media/audio.js';
import { el, button, card, header, pill } from './components.js';

export async function renderSettings() {
  const state = getState();
  const root = el('div', { class: 'page' });
  root.append(header(t('settings.title')));

  const languageButtons = LANGUAGES.map(([code, label]) =>
    button(label, () => setLang(code), `btn btn-small ${getLang() === code ? 'btn-primary' : 'btn-outline'}`),
  );

  const levelButtons = LEVELS.map((level) =>
    button(level, () => {
      patchState({ level });
      window.dispatchEvent(new CustomEvent('jlpt:refresh'));
    }, `btn btn-small ${state.level === level ? 'btn-primary' : 'btn-outline'}`),
  );

  const fontButtons = [1, 1.15, 1.3].map((scale) =>
    button(`${scale}×`, () => {
      patchState({ fontScale: scale });
      window.dispatchEvent(new CustomEvent('jlpt:refresh'));
    }, `btn btn-small ${state.fontScale === scale ? 'btn-primary' : 'btn-outline'}`),
  );

  const answered = Object.keys(state.history).length;
  const correct = Object.values(state.history).filter((entry) => entry.c === 1).length;
  const mistakes = Object.values(state.history).filter((entry) => entry.c === 0).length;

  root.append(
    card('settings-card', [
      el('h2', { text: t('settings.language') }),
      el('div', { class: 'button-row' }, languageButtons),
    ]),
    card('settings-card', [
      el('h2', { text: t('settings.level') }),
      el('div', { class: 'button-row' }, levelButtons),
    ]),
    card('settings-card', [
      el('h2', { text: t('settings.font') }),
      el('div', { class: 'button-row' }, fontButtons),
    ]),
    card('settings-card', [
      el('h2', { text: t('settings.data') }),
      el('div', { class: 'data-list' }, [
        el('div', [el('span', { class: 'muted', text: t('settings.answered') }), el('strong', { text: `${answered} (${correct} ${t('progress.correct').toLowerCase()})` })]),
        el('div', [el('span', { class: 'muted', text: t('settings.bookmarks') }), el('strong', { text: String(state.bookmarks.length) })]),
        el('div', [el('span', { class: 'muted', text: t('settings.mistakes') }), el('strong', { text: String(mistakes) })]),
      ]),
      button(t('settings.reset'), async () => {
        if (!window.confirm(t('settings.resetConfirm'))) return;
        for (const key of Object.keys(state.audioSources)) {
          try {
            await removeAudio(key);
          } catch (err) {
            console.warn('audio cleanup failed', err);
          }
        }
        resetAll();
        window.dispatchEvent(new CustomEvent('jlpt:refresh'));
      }, 'btn btn-danger btn-small'),
    ]),
    card('settings-card', [
      el('h2', { text: t('settings.about') }),
      pill('JLPT Dojo'),
      el('p', { class: 'muted small', text: t('settings.sourceNote') }),
    ]),
  );

  return root;
}
