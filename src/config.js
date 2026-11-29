// Base URL is derived from this module's own URL, so the site works both at
// https://user.github.io/ and https://user.github.io/<repo>/ without config.
export const BASE = new URL('../', import.meta.url).pathname;
export const DATA = `${BASE}data/`;

export const LEVELS = ['N1', 'N2', 'N3'];
export const SECTIONS = ['vocabulary', 'grammar', 'reading', 'listening'];

export function mondaiUrl(level, info) {
  return `${DATA}${level}/by_mondai/${info.relative_path}`;
}

export function examUrl(level, examId) {
  return `${DATA}${level}/by_exam/${String(examId).slice(0, 4)}_${String(examId).slice(4)}.json`;
}
