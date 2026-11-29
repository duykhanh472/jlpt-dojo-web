import { DATA, mondaiUrl, examUrl } from '../config.js';

const cache = new Map();

export async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${url}`);
  return response.json();
}

export function loadJson(url) {
  if (!cache.has(url)) {
    const promise = fetchJson(url).catch((err) => {
      cache.delete(url);
      throw err;
    });
    cache.set(url, promise);
  }
  return cache.get(url);
}

function passageContext(passage) {
  return {
    id: passage.id || '',
    text_html: passage.text_html || '',
    text_plain: passage.text_plain || '',
    images: passage.images || [],
  };
}

function singleGroup(question) {
  return { id: question.id, kind: 'single', passage: null, questions: [{ ...question }] };
}

function passageGroup(passage) {
  const context = passageContext(passage);
  return {
    id: passage.id || `passage_${(passage.questions || [])[0]?.id || Math.random()}`,
    kind: 'passage',
    passage: context,
    questions: (passage.questions || []).map((q) => ({ ...q, passage: context })),
  };
}

// A "group" is one practice unit: a whole passage with all of its questions,
// or one standalone question. Return both groups and the flat question list.
export async function loadMondai(level, info) {
  const data = await loadJson(mondaiUrl(level, info));
  const groups = Array.isArray(data.passages)
    ? data.passages.map(passageGroup)
    : (data.questions || []).map(singleGroup);
  const questions = groups.flatMap((group) => group.questions);
  return { level, info, questions, groups };
}

export async function loadExam(level, examId) {
  const data = await loadJson(examUrl(level, examId));
  const groups = [];
  let current = null;

  for (const question of data.questions || []) {
    const text = question.passage?.text_html || '';
    if (!text) {
      current = null;
      groups.push(singleGroup(question));
      continue;
    }
    if (current && current.kind === 'passage' && current.passage.text_html === text) {
      current.questions.push({ ...question, passage: current.passage });
    } else {
      const context = passageContext(question.passage);
      current = {
        id: context.id || `passage_${question.id}`,
        kind: 'passage',
        passage: context,
        questions: [{ ...question, passage: context }],
      };
      groups.push(current);
    }
  }

  const questions = groups.flatMap((group) => group.questions);
  return { level, examId, data, questions, groups };
}

export function metadataUrl(name) {
  return `${DATA}metadata/${name}`;
}
