import { DATA, LEVELS, SECTIONS } from '../config.js';
import { loadJson, metadataUrl } from './loader.js';

let cache = null;
let indexCache = null;

// A tiny static index (question IDs per Mondai) lets the home and progress
// screens show counts without downloading every question bank.
export async function getMondaiIndex() {
  if (!indexCache) indexCache = await loadJson(`${DATA}mondai_index.json`);
  return indexCache;
}

export async function mondaiStats(state) {
  const index = await getMondaiIndex();
  const result = {};
  for (const level of LEVELS) {
    result[level] = {};
    for (const [mondaiId, ids] of Object.entries(index[level] || {})) {
      let answered = 0;
      let correct = 0;
      let mistakes = 0;
      for (const id of ids) {
        const entry = state.history[id];
        if (!entry) continue;
        answered += 1;
        if (entry.c === 1) correct += 1;
        else mistakes += 1;
      }
      result[level][mondaiId] = { answered, correct, mistakes, total: ids.length };
    }
  }
  return result;
}

// The catalog is built in the browser from the shipped metadata files, so no
// generated JS or build step is needed.
export async function getCatalog() {
  if (cache) return cache;

  const [c1, c2, c3, matrix] = await Promise.all([
    loadJson(metadataUrl('mondai_catalog_n1.json')),
    loadJson(metadataUrl('mondai_catalog_n2.json')),
    loadJson(metadataUrl('mondai_catalog_n3.json')),
    loadJson(metadataUrl('exam_availability_matrix.json')),
  ]);

  const levels = {};
  [['N1', c1], ['N2', c2], ['N3', c3]].forEach(([level, catalog]) => {
    const mondais = Object.values(catalog)
      .map((info) => ({ ...info, level }))
      .sort((a, b) =>
        SECTIONS.indexOf(a.section) - SECTIONS.indexOf(b.section) || a.mondai_num - b.mondai_num,
      );

    const sessions = Object.values(matrix.levels[level].sessions)
      .map((session) => ({ ...session, level }))
      .sort((a, b) => b.year - a.year || b.month - a.month);

    levels[level] = { mondais, sessions };
  });

  cache = levels;
  return levels;
}

export function sessionLabel(session) {
  return `${session.year}.${String(session.month).padStart(2, '0')}`;
}

export function findMondai(levels, level, mondaiId) {
  return levels[level]?.mondais.find((m) => m.mondai_id === mondaiId) || null;
}

export function findSession(levels, level, examId) {
  return levels[level]?.sessions.find((s) => s.exam_id === examId) || null;
}

export function mondaiCount(levelEntry, section) {
  return levelEntry.mondais
    .filter((m) => m.section === section)
    .reduce((sum, m) => sum + m.total_questions, 0);
}

export function totalMondaiCount(levelEntry) {
  return levelEntry.mondais.reduce((sum, m) => sum + m.total_questions, 0);
}

export function isValidLevel(levels, level) {
  return LEVELS.includes(level) && Boolean(levels[level]);
}
