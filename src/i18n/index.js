import en from './en.js';
import vi from './vi.js';
import ja from './ja.js';
import { getState, patchState } from '../data/store.js';

const dictionaries = { vi, en, ja };

export const LANGUAGES = [
  ['vi', 'TIỆNG VIỆT'],
  ['en', 'ENGLISH'],
  ['ja', '日本語'],
];

export function initLang() {
  document.documentElement.lang = getState().lang;
}

export function getLang() {
  return getState().lang;
}

export function setLang(lang) {
  if (!dictionaries[lang]) return;
  patchState({ lang });
  document.documentElement.lang = lang;
  window.dispatchEvent(new CustomEvent('jlpt:langchange'));
}

export function t(key) {
  const lang = getLang();
  return dictionaries[lang]?.[key] ?? en[key] ?? vi[key] ?? key;
}
