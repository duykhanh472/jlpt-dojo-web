export const SECTION_MINUTES = {
  N1: { vocabulary: 18, grammar: 22, reading: 70, listening: 60 },
  N2: { vocabulary: 15, grammar: 20, reading: 70, listening: 50 },
  N3: { vocabulary: 15, grammar: 18, reading: 40, listening: 40 },
};

export function sectionOf(question) {
  const prefix = String(question.mondai_id || '').split('_')[0];
  if (prefix === 'vocab') return 'vocabulary';
  return ['grammar', 'reading', 'listening'].includes(prefix) ? prefix : 'other';
}

export function groupBySection(questions) {
  const groups = { vocabulary: [], grammar: [], reading: [], listening: [] };
  for (const q of questions) {
    const section = sectionOf(q);
    (groups[section] || groups.other || (groups.other = [])).push(q);
  }
  return groups;
}

export function examMinutes(level, sections) {
  const table = SECTION_MINUTES[level] || SECTION_MINUTES.N3;
  return sections.reduce((sum, section) => sum + (table[section] || 0), 0);
}

export function scoreExam(questions, answers) {
  let correct = 0;
  let points = 0;
  let maxPoints = 0;
  for (const q of questions) {
    maxPoints += q.points || 1;
    if (answers[q.id] === q.correct_answer) {
      correct += 1;
      points += q.points || 1;
    }
  }
  return {
    correct,
    total: questions.length,
    points,
    maxPoints,
    accuracy: questions.length ? Math.round((correct / questions.length) * 100) : 0,
  };
}

export function formatDuration(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}
