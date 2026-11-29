export function shuffle(list) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function isMistake(state, questionId) {
  const entry = state.history[questionId];
  return Boolean(entry && entry.c === 0);
}

export function isAnswered(state, questionId) {
  return Boolean(state.history[questionId]);
}

// mode: 'normal' | 'mistakes' | 'shuffle'
export function pickBatch(questions, mode, state, { limit = 10, seen = new Set() } = {}) {
  const pool = questions.filter((q) => {
    if (seen.has(q.id)) return false;
    if (mode === 'mistakes') return isMistake(state, q.id);
    if (mode === 'shuffle') return true;
    return !isAnswered(state, q.id);
  });
  return shuffle(pool).slice(0, limit);
}

export function unitAnswered(unit, state) {
  return unit.questions.every((q) => isAnswered(state, q.id));
}

export function unitHasMistake(unit, state) {
  return unit.questions.some((q) => isMistake(state, q.id));
}

// A unit is a whole passage (with all its questions) or a standalone question.
export function pickUnits(groups, mode, state, { limit = 5, seen = new Set() } = {}) {
  const pool = groups.filter((group) => {
    if (seen.has(group.id)) return false;
    if (mode === 'mistakes') return unitHasMistake(group, state);
    if (mode === 'shuffle') return true;
    return !unitAnswered(group, state);
  });
  return shuffle(pool).slice(0, limit);
}

export function countProgress(questions, state) {
  let answered = 0;
  let correct = 0;
  let mistakes = 0;
  for (const q of questions) {
    const entry = state.history[q.id];
    if (!entry) continue;
    answered += 1;
    if (entry.c === 1) correct += 1;
    else mistakes += 1;
  }
  return { answered, correct, mistakes, total: questions.length };
}
