import { go } from '../router.js';
import { sessionLabel } from '../data/catalog.js';
import { t } from '../i18n/index.js';
import { el, button, card, header, pill } from './components.js';

export async function renderExams(route, levels) {
  const level = route.level;
  const root = el('div', { class: 'page' });
  root.append(header(t('exams.title'), t('exams.subtitle')));

  if (!levels[level]) return root;

  for (const session of levels[level].sessions) {
    const counts = Object.entries(session.sections)
      .filter(([, count]) => count > 0)
      .map(([section, count]) => `${t(`section.${section}`)} ${count}`)
      .join(' · ');

    root.append(
      card('exam-row', [
        el('div', { class: 'exam-row-main' }, [
          el('div', { class: 'row wrap' }, [
            el('strong', { text: sessionLabel(session) }),
            session.partial ? pill(t('exams.partial'), 'warn') : null,
            session.has_listening ? null : pill(t('listening.noListening'), 'muted-pill'),
          ]),
          el('p', { class: 'muted small', text: `${session.total_questions} ${t('common.questions')} · ${counts}` }),
        ]),
        button(t('exams.start'), () => go(`/exam/${level}/${session.exam_id}`), 'btn btn-small btn-primary'),
      ]),
    );
  }

  root.append(el('p', { class: 'footnote muted small', text: t('exams.note') }));
  return root;
}
