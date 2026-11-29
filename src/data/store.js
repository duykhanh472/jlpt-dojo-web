// All user state lives in one versioned localStorage key. No server, no sync.
const KEY = 'jlpt-dojo:v1';

function defaults() {
  return {
    level: 'N3',
    lang: 'vi',
    fontScale: 1,
    history: {}, // questionId -> { c: 0|1, n: attempts, t: timestamp }
    bookmarks: [],
    audioSources: {}, // "LEVEL:examId" -> { kind: 'file' | 'drive', url? }
    examSections: {}, // level -> [section, ...]
  };
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaults();
    return { ...defaults(), ...JSON.parse(raw) };
  } catch {
    return defaults();
  }
}

let state = load();

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch (err) {
    console.warn('Unable to save local data', err);
  }
}

export function getState() {
  return state;
}

export function patchState(patch) {
  state = { ...state, ...patch };
  persist();
  return state;
}

export function recordAnswer(questionId, correct) {
  const prev = state.history[questionId] || { n: 0 };
  state.history[questionId] = {
    c: correct ? 1 : 0,
    n: (prev.n || 0) + 1,
    t: Date.now(),
  };
  persist();
}

export function isBookmarked(questionId) {
  return state.bookmarks.includes(questionId);
}

export function toggleBookmark(questionId) {
  const list = state.bookmarks.slice();
  const index = list.indexOf(questionId);
  if (index >= 0) list.splice(index, 1);
  else list.push(questionId);
  state.bookmarks = list;
  persist();
  return index < 0;
}

export function clearBookmarks() {
  state.bookmarks = [];
  persist();
}

export function getAudioSource(key) {
  return state.audioSources[key] || null;
}

export function setAudioSource(key, source) {
  state.audioSources = { ...state.audioSources, [key]: source };
  persist();
}

export function clearAudioSource(key) {
  const sources = { ...state.audioSources };
  delete sources[key];
  state.audioSources = sources;
  persist();
}

export function getExamSections(level) {
  return state.examSections[level] || null;
}

export function setExamSections(level, sections) {
  state.examSections = { ...state.examSections, [level]: sections };
  persist();
}

export function resetAll() {
  state = defaults();
  persist();
}
