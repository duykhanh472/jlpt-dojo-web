import { SECTIONS } from '../config.js';
import { go } from '../router.js';
import { findSession, sessionLabel } from '../data/catalog.js';
import { loadExam } from '../data/loader.js';
import { getExamSections, setExamSections, recordAnswer } from '../data/store.js';
import { groupBySection, sectionOf, examMinutes, scoreExam, formatDuration } from '../domain/exam.js';
import { setCleanup } from '../lifecycle.js';
import { t } from '../i18n/index.js';
import { el, button, card, pill, createRichText, renderRichText, confirm } from './components.js';

function circled(num) {
  return num > 20 ? String(num) : String.fromCharCode(0x2460 + num - 1);
}

export async function renderExam(route, levels) {
  const level = route.level;
  const root = el('div', { class: 'page exam-page' });

  const session = findSession(levels, level, route.examId);
  if (!session) {
    root.append(el('div', { class: 'state-view', text: t('common.error') }));
    return root;
  }

  const { questions: all, groups: examUnits } = await loadExam(level, route.examId);
  const groups = groupBySection(all);
  const unitsBySection = { vocabulary: [], grammar: [], reading: [], listening: [] };
  for (const unit of examUnits) {
    const section = sectionOf(unit.questions[0]);
    (unitsBySection[section] || (unitsBySection[section] = [])).push(unit);
  }
  const available = SECTIONS.filter((section) => groups[section].length);
  let selected = (getExamSections(level) || available).filter((section) => available.includes(section));
  if (!selected.length) selected = available.slice();

  let ordered = [];
  let answers = {};
  let flags = new Set();
  let current = 0;
  let startedAt = 0;
  let deadline = 0;
  let timerId = null;

  setCleanup(() => {
    if (timerId) clearInterval(timerId);
  });

  function backHeader(title, target) {
    return el('header', { class: 'page-header with-back' }, [
      button('‹', () => go(target), 'icon-btn'),
      el('div', [
        el('h1', { text: title }),
        el('p', { class: 'muted', text: sessionLabel(session) }),
      ]),
    ]);
  }

  function renderSetup() {
    const summary = el('p', { class: 'muted' });
    const updateSummary = () => {
      const count = selected.reduce((sum, section) => sum + groups[section].length, 0);
      summary.textContent = `${count} ${t('common.questions')} · ${examMinutes(level, selected)} ${t('exams.minutes')}`;
    };

    const checks = available.map((section) => {
      const input = el('input', { type: 'checkbox', checked: selected.includes(section) });
      input.addEventListener('change', () => {
        selected = input.checked
          ? [...selected, section]
          : selected.filter((s) => s !== section);
        setExamSections(level, selected);
        updateSummary();
      });
      return el('label', { class: 'check-row' }, [
        input,
        el('span', { text: `${t(`section.${section}`)} (${groups[section].length})` }),
      ]);
    });

    updateSummary();
    root.replaceChildren(
      backHeader(t('exams.title'), `/exams/${level}`),
      card('setup-card', [
        session.partial ? pill(t('exams.partial'), 'warn') : null,
        el('h2', { text: `${t('exams.sections')}` }),
        el('div', { class: 'check-list' }, checks),
        summary,
        button(t('exams.start'), startExam, 'btn btn-primary'),
      ]),
    );
  }

  function startExam() {
    ordered = selected.flatMap((section) => unitsBySection[section] || []);
    if (!ordered.length) return;
    answers = {};
    flags = new Set();
    current = 0;
    startedAt = Date.now();
    deadline = startedAt + examMinutes(level, selected) * 60 * 1000;
    renderRunning();
  }

  function renderRunning() {
    const timer = el('span', { class: 'pill timer', id: 'exam-timer' });
    const body = el('div', { id: 'exam-body' });
    const sheet = el('div', { class: 'answer-sheet', id: 'exam-sheet' });
    const headerBar = el('header', { class: 'exam-bar' }, [
      el('div', [
        el('strong', { text: sessionLabel(session) }),
        el('p', { class: 'muted small', text: `${all.length} ${t('common.questions')}` }),
      ]),
      timer,
      button(t('exams.submit'), () => {
        if (confirm(t('exams.submitConfirm'))) finish(false);
      }, 'btn btn-small btn-primary'),
    ]);

    root.replaceChildren(
      el('div', { class: 'exam-running' }, [
        headerBar,
        el('div', { class: 'exam-layout' }, [body, sheet]),
      ]),
    );

    function updateTimer() {
      const remaining = Math.max(0, deadline - Date.now());
      timer.textContent = `${t('exams.countDown')} ${formatDuration(remaining)}`;
      timer.classList.toggle('danger', remaining < 60000);
      if (remaining <= 0) finish(true);
    }
    updateTimer();
    if (timerId) clearInterval(timerId);
    timerId = setInterval(updateTimer, 1000);
    setCleanup(() => {
      if (timerId) clearInterval(timerId);
      timerId = null;
    });

    function renderCurrent() {
      const unit = ordered[current];
      const questionViews = unit.questions.map((q) => {
        const optionButtons = q.options.map((opt, i) =>
          button(`${circled(opt.id || i + 1)}  ${opt.text}`, () => {
            answers[q.id] = opt.id;
            renderCurrent();
          }, `option-btn${answers[q.id] === opt.id ? ' selected' : ''}`),
        );
        return { q, optionButtons };
      });

      const flagButton = button(
        flags.has(unit.id) ? `⚑ ${t('exams.flagged')}` : `⚑ ${t('exams.flag')}`,
        () => {
          if (flags.has(unit.id)) flags.delete(unit.id);
          else flags.add(unit.id);
          renderCurrent();
        },
        `btn btn-small ${flags.has(unit.id) ? 'btn-primary' : 'btn-outline'}`,
      );

      body.replaceChildren(
        card('question-card', [
          el('div', { class: 'row between' }, [
            el('span', { class: 'pill', text: `${t('exams.questionNav')} ${current + 1}/${ordered.length}` }),
            flagButton,
          ]),
          unit.kind === 'passage'
            ? createRichText(unit.passage.text_html, 'rich-text passage-text')
            : null,
          ...questionViews.flatMap((view, qi) => [
            unit.questions.length > 1
              ? el('span', { class: 'pill small', text: `${t('drill.question')} ${qi + 1}` })
              : null,
            view.q.images?.length
              ? el('p', { class: 'image-note muted small', text: t('listening.audioMissing') })
              : null,
            createRichText(view.q.prompt_html, 'rich-text prompt-text'),
            el('div', { class: 'options' }, view.optionButtons),
          ]),
        ]),
        el('div', { class: 'drill-actions' }, [
          button(t('common.back'), () => {
            current = Math.max(0, current - 1);
            renderCurrent();
          }, 'btn btn-outline'),
          button(t('drill.next'), () => {
            current = Math.min(ordered.length - 1, current + 1);
            renderCurrent();
          }, 'btn btn-primary'),
        ]),
      );

      const navButtons = ordered.map((item, i) => {
        const classes = ['sheet-btn'];
        if (item.questions.some((q) => answers[q.id] !== undefined)) classes.push('answered');
        if (flags.has(item.id)) classes.push('flagged');
        if (i === current) classes.push('current');
        const label = button(String(i + 1), () => {
          current = i;
          renderCurrent();
        }, classes.join(' '));
        label.title = `${item.questions.length} ${t('common.questions')}`;
        return label;
      });
      sheet.replaceChildren(
        el('strong', { class: 'small', text: t('exams.questionNav') }),
        el('div', { class: 'sheet-grid' }, navButtons),
      );
    }

    renderCurrent();
  }

  function finish(timedOut) {
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
    const duration = Date.now() - startedAt;
    const flat = ordered.flatMap((unit) => unit.questions);
    const score = scoreExam(flat, answers);
    for (const q of flat) {
      if (answers[q.id] !== undefined) recordAnswer(q.id, answers[q.id] === q.correct_answer);
    }

    const sectionRows = available
      .filter((section) => flat.some((q) => q.mondai_id?.startsWith(section === 'vocabulary' ? 'vocab' : section)))
      .map((section) => {
        const items = flat.filter((q) => q.mondai_id?.startsWith(section === 'vocabulary' ? 'vocab' : section));
        const right = items.filter((q) => answers[q.id] === q.correct_answer).length;
        return el('div', { class: 'breakdown-row' }, [
          el('span', { text: t(`section.${section}`) }),
          el('strong', { text: `${right}/${items.length}` }),
        ]);
      });

    const reviewCards = flat.map((q) => {
      const picked = q.options.find((o) => o.id === answers[q.id]);
      const correct = q.options.find((o) => o.id === q.correct_answer);
      const transcript = q.explanation?.transcript_text;
      let transcriptBox = null;
      const transcriptButton = button(t('drill.showTranscript'), () => {}, 'btn btn-small btn-outline');
      transcriptButton.hidden = !transcript;
      if (transcript) {
        transcriptBox = el('div', { class: 'transcript-box rich-text hidden' });
        renderRichText(transcriptBox, transcript);
        transcriptButton.onclick = () => {
          const opening = transcriptBox.classList.toggle('hidden') === false;
          transcriptButton.textContent = opening ? t('drill.hideTranscript') : t('drill.showTranscript');
        };
      }
      return card('review-card', [
        el('div', { class: 'row between' }, [
          el('span', { class: 'pill', text: String(flat.indexOf(q) + 1) }),
          el('span', {
            class: answers[q.id] === q.correct_answer ? 'good-text' : 'bad-text',
            text: answers[q.id] === q.correct_answer ? t('drill.correct') : t('drill.incorrect'),
          }),
        ]),
        createRichText(q.prompt_html, 'rich-text small-text'),
        el('p', { class: 'small', text: `${t('exams.yourAnswer')}: ${picked?.text || t('exams.unanswered')}` }),
        el('p', { class: 'small', text: `${t('exams.correctAnswer')}: ${correct?.text || '—'}` }),
        transcriptButton,
        transcriptBox,
      ]);
    });

    root.replaceChildren(
      backHeader(t('exams.result'), `/exams/${level}`),
      card('result-card', [
        timedOut ? pill(t('exams.timeUp'), 'warn') : null,
        el('div', { class: 'result-grid' }, [
          el('div', [el('span', { class: 'muted small', text: t('exams.score') }), el('strong', { text: `${score.points}/${score.maxPoints}` })]),
          el('div', [el('span', { class: 'muted small', text: t('exams.accuracy') }), el('strong', { text: `${score.accuracy}%` })]),
          el('div', [el('span', { class: 'muted small', text: t('exams.duration') }), el('strong', { text: formatDuration(duration) })]),
          el('div', [el('span', { class: 'muted small', text: t('progress.correct') }), el('strong', { text: `${score.correct}/${score.total}` })]),
        ]),
        el('h3', { text: t('exams.bySection') }),
        el('div', { class: 'breakdown' }, sectionRows),
        el('div', { class: 'card-actions' }, [
          button(t('exams.retake'), () => go(`/exam/${level}/${session.exam_id}`), 'btn btn-primary'),
          button(t('exams.backList'), () => go(`/exams/${level}`), 'btn btn-outline'),
        ]),
      ]),
      el('h2', { class: 'section-heading', text: t('exams.review') }),
      ...reviewCards,
    );
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  renderSetup();
  return root;
}
