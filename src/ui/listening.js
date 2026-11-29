import { go } from '../router.js';
import { findSession, findMondai, sessionLabel } from '../data/catalog.js';
import { loadExam } from '../data/loader.js';
import { setAudioSource, clearAudioSource, getAudioSource, recordAnswer, isBookmarked, toggleBookmark } from '../data/store.js';
import { audioKey, saveAudio, getAudio, removeAudio } from '../media/audio.js';
import { scoreExam } from '../domain/exam.js';
import { setCleanup } from '../lifecycle.js';
import { t } from '../i18n/index.js';
import { el, button, card, pill, createRichText, renderRichText } from './components.js';

function circled(num) {
  return num > 20 ? String(num) : String.fromCharCode(0x2460 + num - 1);
}

export async function renderListening(route, levels) {
  const level = route.level;
  const mondaiFilter = route.query.get('mondai');
  const root = el('div', { class: 'page' });
  root.append(
    el('header', { class: 'page-header with-back' }, [
      button('‹', () => go(`/exams/${level}`), 'icon-btn'),
      el('div', [
        el('h1', { text: t('listening.title') }),
        el('p', { class: 'muted', text: t('listening.selectExam') }),
      ]),
    ]),
  );

  if (!levels[level]) return root;

  if (!route.examId) {
    const info = mondaiFilter ? findMondai(levels, level, mondaiFilter) : null;
    if (info) root.querySelector('p').textContent = info.name_jp;
    const sessions = levels[level].sessions.filter((s) =>
      s.has_listening && (!mondaiFilter || (s.mondai_counts[mondaiFilter] || 0) > 0),
    );
    for (const session of sessions) {
      root.append(
        card('exam-row', [
          el('div', {}, [
            el('strong', { text: sessionLabel(session) }),
            el('p', { class: 'muted small', text: `${session.sections.listening} ${t('common.questions')} · ${session.listening_track_layout}` }),
          ]),
          button(t('home.practice'), () => go(`/listening/${level}/${session.exam_id}`), 'btn btn-small btn-primary'),
        ]),
      );
    }
    if (!sessions.length) root.append(el('p', { class: 'muted', text: t('listening.noListening') }));
    return root;
  }

  const session = findSession(levels, level, route.examId);
  if (!session || !session.has_listening) {
    root.append(el('p', { class: 'muted', text: t('listening.noListening') }));
    return root;
  }

  const { questions: all } = await loadExam(level, route.examId);
  const questions = all.filter((q) => String(q.mondai_id || '').startsWith('listening'));
  if (!questions.length) {
    root.append(el('p', { class: 'muted', text: t('listening.noListening') }));
    return root;
  }

  const driveUrls = [...new Set(questions.map((q) => q.media?.audio_url).filter(Boolean))];
  const key = audioKey(level, route.examId);
  let objectUrl = null;
  setCleanup(() => {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  });

  const audio = el('audio', { controls: true, preload: 'none' });
  const sourceLabel = el('span', { class: 'pill', text: t('listening.noAudio') });
  const fileInput = el('input', { type: 'file', accept: 'audio/*', class: 'hidden' });

  async function attachFile(file) {
    if (!file) return;
    await saveAudio(key, file);
    setAudioSource(key, { kind: 'file', name: file.name });
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = URL.createObjectURL(file);
    audio.src = objectUrl;
    sourceLabel.textContent = `${t('listening.fileSource')}: ${file.name}`;
    sourceLabel.classList.add('done');
  }

  fileInput.addEventListener('change', () => attachFile(fileInput.files?.[0]));

  const source = getAudioSource(key);
  if (source?.kind === 'file') {
    const blob = await getAudio(key);
    if (blob) {
      objectUrl = URL.createObjectURL(blob);
      audio.src = objectUrl;
      sourceLabel.textContent = `${t('listening.fileSource')}: ${source.name || ''}`;
      sourceLabel.classList.add('done');
    } else {
      clearAudioSource(key);
    }
  } else if (source?.kind === 'drive') {
    sourceLabel.textContent = t('listening.driveSource');
  }

  const trackButtons = driveUrls.map((url, i) =>
    button(`${t('listening.track')} ${i + 1}`, () => {
      window.open(url, '_blank', 'noopener');
      setAudioSource(key, { kind: 'drive' });
      sourceLabel.textContent = t('listening.driveSource');
    }, 'btn btn-small btn-outline'),
  );

  root.append(
    card('audio-card', [
      el('div', { class: 'row between' }, [
        el('strong', { text: `${t('listening.fullTest')} · ${sessionLabel(session)}` }),
        sourceLabel,
      ]),
      audio,
      el('div', { class: 'card-actions wrap' }, [
        button(t('listening.chooseFile'), () => fileInput.click(), 'btn btn-small btn-primary'),
        ...trackButtons,
        button(t('listening.detach'), async () => {
          await removeAudio(key);
          clearAudioSource(key);
          if (objectUrl) {
            URL.revokeObjectURL(objectUrl);
            objectUrl = null;
          }
          audio.removeAttribute('src');
          audio.load();
          fileInput.value = '';
          sourceLabel.textContent = t('listening.noAudio');
          sourceLabel.classList.remove('done');
        }, 'btn btn-small btn-ghost'),
        fileInput,
      ]),
      driveUrls.length
        ? el('p', { class: 'muted small', text: `${t('listening.tracks')}: ${driveUrls.length}` })
        : null,
      el('p', { class: 'muted small', text: t('listening.hint') }),
    ]),
  );

  const groups = [];
  for (const q of questions) {
    if (!groups.length || groups[groups.length - 1].mondaiId !== q.mondai_id) {
      groups.push({ mondaiId: q.mondai_id, questions: [] });
    }
    groups[groups.length - 1].questions.push(q);
  }

  const answers = {};
  const testBody = el('div', { class: 'listening-test' });
  const submitButton = button(t('listening.submit'), submit, 'btn btn-primary');
  submitButton.disabled = true;

  for (const group of groups) {
    const info = findMondai(levels, level, group.mondaiId);
    testBody.append(el('h2', { class: 'section-heading', text: info?.name_jp || group.mondaiId }));

    for (const q of group.questions) {
      const optionButtons = q.options.map((opt, i) =>
        button(`${circled(opt.id || i + 1)}  ${opt.text}`, () => {
          answers[q.id] = opt.id;
          optionButtons.forEach((b, j) => b.classList.toggle('selected', q.options[j].id === answers[q.id]));
          submitButton.disabled = !questions.every((item) => answers[item.id] !== undefined);
        }, 'option-btn'),
      );

      const bookmarkButton = button(
        isBookmarked(q.id) ? '★' : '☆',
        () => {
          const saved = toggleBookmark(q.id);
          bookmarkButton.textContent = saved ? '★' : '☆';
        },
        'icon-btn',
      );

      testBody.append(
        card('question-card listening-question', [
          el('div', { class: 'row between' }, [
            el('span', { class: 'pill', text: `${t('drill.question')} ${q.order}` }),
            bookmarkButton,
          ]),
          q.images?.length
            ? el('p', { class: 'image-note muted small', text: t('listening.audioMissing') })
            : null,
          createRichText(q.prompt_html, 'rich-text prompt-text'),
          el('div', { class: 'options' }, optionButtons),
        ]),
      );
    }
  }

  root.append(
    testBody,
    el('p', { class: 'hint muted small', text: t('listening.answerAll') }),
    el('div', { class: 'drill-actions' }, [submitButton]),
  );

  function submit() {
    if (!questions.every((q) => answers[q.id] !== undefined)) return;

    for (const q of questions) {
      recordAnswer(q.id, answers[q.id] === q.correct_answer);
    }
    const score = scoreExam(questions, answers);

    const review = questions.map((q) => {
      const picked = q.options.find((o) => o.id === answers[q.id]);
      const correct = q.options.find((o) => o.id === q.correct_answer);
      const transcript = q.explanation?.transcript_text;
      const transcriptBox = transcript ? el('div', { class: 'transcript-box rich-text' }) : null;
      if (transcriptBox) renderRichText(transcriptBox, transcript);
      return card('review-card', [
        el('div', { class: 'row between' }, [
          el('span', { class: 'pill', text: `${t('drill.question')} ${q.order}` }),
          el('span', {
            class: answers[q.id] === q.correct_answer ? 'good-text' : 'bad-text',
            text: answers[q.id] === q.correct_answer ? t('drill.correct') : t('drill.incorrect'),
          }),
        ]),
        createRichText(q.prompt_html, 'rich-text small-text'),
        el('p', { class: 'small', text: `${t('exams.yourAnswer')}: ${picked?.text || '—'}` }),
        el('p', { class: 'small', text: `${t('exams.correctAnswer')}: ${correct?.text || '—'}` }),
        transcriptBox,
      ]);
    });

    root.replaceChildren(
      el('header', { class: 'page-header with-back' }, [
        button('‹', () => go(`/exams/${level}`), 'icon-btn'),
        el('div', [
          el('h1', { text: t('listening.result') }),
          el('p', { class: 'muted', text: sessionLabel(session) }),
        ]),
      ]),
      card('result-card', [
        el('div', { class: 'result-grid' }, [
          el('div', [el('span', { class: 'muted small', text: t('exams.score') }), el('strong', { text: `${score.points}/${score.maxPoints}` })]),
          el('div', [el('span', { class: 'muted small', text: t('exams.accuracy') }), el('strong', { text: `${score.accuracy}%` })]),
          el('div', [el('span', { class: 'muted small', text: t('progress.correct') }), el('strong', { text: `${score.correct}/${score.total}` })]),
        ]),
        el('div', { class: 'card-actions' }, [
          button(t('exams.retake'), () => go(`/listening/${level}/${route.examId}`), 'btn btn-primary'),
          button(t('exams.backList'), () => go(`/exams/${level}`), 'btn btn-outline'),
        ]),
      ]),
      el('h2', { class: 'section-heading', text: t('exams.review') }),
      ...review,
    );
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  return root;
}
