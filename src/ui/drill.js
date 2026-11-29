import { go } from '../router.js';
import { findMondai, sessionLabel } from '../data/catalog.js';
import { loadMondai } from '../data/loader.js';
import { getState, recordAnswer, isBookmarked, toggleBookmark } from '../data/store.js';
import { pickUnits, isMistake } from '../domain/practice.js';
import { t } from '../i18n/index.js';
import { el, button, card, createRichText, renderRichText } from './components.js';

function circled(num) {
  return num > 20 ? String(num) : String.fromCharCode(0x2460 + num - 1);
}

export async function renderDrill(route, levels) {
  const level = route.level;
  const mondaiId = route.mondaiId;
  const mode = ['normal', 'mistakes', 'shuffle'].includes(route.query.get('mode'))
    ? route.query.get('mode')
    : 'normal';

  const root = el('div', { class: 'page drill-page' });
  if (!levels[level]) {
    root.append(el('div', { class: 'state-view', text: t('common.error') }));
    return root;
  }

  let units = [];
  let questions = [];
  let title = t('drill.shuffle');

  if (mondaiId === 'all') {
    const sets = await Promise.all(levels[level].mondais.map((info) => loadMondai(level, info)));
    units = sets.flatMap((set) => set.groups);
    questions = sets.flatMap((set) => set.questions);
  } else {
    const info = findMondai(levels, level, mondaiId);
    if (!info) {
      root.append(el('div', { class: 'state-view', text: t('common.error') }));
      return root;
    }
    const loaded = await loadMondai(level, info);
    units = loaded.groups;
    questions = loaded.questions;
    title = info.name_jp;
  }

  let batch = [];
  let index = 0;
  let answers = {};
  let checked = false;
  const seen = new Set();
  const modeLabel = t(mode === 'mistakes' ? 'drill.review' : mode === 'shuffle' ? 'drill.shuffle' : 'drill.normal');

  root.append(
    el('header', { class: 'drill-header' }, [
      button('‹', () => go('/'), 'icon-btn'),
      el('div', { class: 'drill-heading' }, [
        el('h1', { text: title }),
        el('p', { class: 'muted small', text: modeLabel }),
      ]),
      el('span', { id: 'drill-counter', class: 'pill' }),
    ]),
  );
  const counter = root.querySelector('#drill-counter');
  const body = el('div', { class: 'drill-body' });
  root.append(body);

  async function nextBatch() {
    batch = pickUnits(units, mode, getState(), { limit: 5, seen });
    batch.forEach((unit) => seen.add(unit.id));
    index = 0;
  }

  async function advance() {
    index += 1;
    if (index >= batch.length) await nextBatch();
    renderStep();
  }

  function renderComplete() {
    counter.textContent = t('drill.completed');
    const hasMistakes = questions.some((q) => isMistake(getState(), q.id));
    body.replaceChildren(
      card('complete-card', [
        el('h2', { text: t('drill.completed') }),
        el('p', {
          class: 'muted',
          text: mode === 'mistakes' ? t('drill.completedMistakes') : t('drill.completedNormal'),
        }),
        el('div', { class: 'card-actions wrap' }, [
          mode !== 'mistakes' && mondaiId !== 'all' && hasMistakes
            ? button(t('drill.practiceMistakes'), () =>
                go(`/drill/${level}/${mondaiId}?mode=mistakes`), 'btn btn-outline')
            : null,
          button(t('drill.backHome'), () => go('/'), 'btn btn-primary'),
        ]),
      ]),
    );
  }

  function renderStep() {
    if (index >= batch.length) {
      renderComplete();
      return;
    }

    const unit = batch[index];
    const isPassage = unit.kind === 'passage';
    answers = {};
    checked = false;
    counter.textContent = `${index + 1}/${batch.length}`;
    const first = unit.questions[0];

    const questionViews = unit.questions.map((q, qi) => {
      const optionButtons = q.options.map((opt, i) =>
        button(`${circled(opt.id || i + 1)}  ${opt.text}`, () => {
          if (checked) return;
          answers[q.id] = opt.id;
          optionButtons.forEach((b, j) => b.classList.toggle('selected', q.options[j].id === answers[q.id]));
          checkButton.disabled = !unit.questions.every((item) => answers[item.id] !== undefined);
        }, 'option-btn'),
      );

      const feedback = el('div', { class: 'feedback-slot' });
      const transcriptButton = button(t('drill.showTranscript'), () => {}, 'btn btn-small btn-outline');
      transcriptButton.hidden = true;
      let transcriptBox = null;
      const transcript = q.explanation?.transcript_text;
      if (transcript) {
        transcriptBox = el('div', { class: 'transcript-box rich-text hidden' });
        renderRichText(transcriptBox, transcript);
        transcriptButton.onclick = () => {
          const opening = transcriptBox.classList.toggle('hidden') === false;
          transcriptButton.textContent = opening ? t('drill.hideTranscript') : t('drill.showTranscript');
        };
      }

      const bookmarkButton = button(
        isBookmarked(q.id) ? '★ ' + t('drill.bookmarked') : '☆ ' + t('drill.bookmark'),
        () => {
          const saved = toggleBookmark(q.id);
          bookmarkButton.textContent = saved ? '★ ' + t('drill.bookmarked') : '☆ ' + t('drill.bookmark');
          bookmarkButton.classList.toggle('active', saved);
        },
        `btn btn-small btn-outline${isBookmarked(q.id) ? ' active' : ''}`,
      );

      const cardEl = card('question-card', [
        el('div', { class: 'question-meta' }, [
          el('span', { class: 'pill', text: isPassage ? `${t('drill.question')} ${qi + 1}` : t('drill.question') }),
          el('span', { class: 'spacer' }),
          bookmarkButton,
        ]),
        q.images?.length
          ? el('p', { class: 'image-note small muted', text: `🖼 ${q.images.length} image(s) — not bundled` })
          : null,
        createRichText(q.prompt_html, 'rich-text prompt-text'),
        el('div', { class: 'options' }, optionButtons),
        feedback,
        transcriptButton,
        transcriptBox,
      ]);

      return { q, optionButtons, feedback, transcriptButton, transcriptBox, cardEl };
    });

    const checkButton = button(
      isPassage ? t('drill.checkPassage') : t('drill.check'),
      () => {
        if (checked) return;
        if (!unit.questions.every((q) => answers[q.id] !== undefined)) return;
        checked = true;

        for (const view of questionViews) {
          const q = view.q;
          const picked = answers[q.id];
          const correct = picked === q.correct_answer;
          recordAnswer(q.id, correct);

          view.optionButtons.forEach((b, j) => {
            b.disabled = true;
            b.classList.toggle('is-correct', q.options[j].id === q.correct_answer);
            b.classList.toggle('is-wrong', q.options[j].id === picked && !correct);
          });

          const chosen = q.options.find((o) => o.id === picked);
          const answer = q.options.find((o) => o.id === q.correct_answer);
          view.feedback.replaceChildren(
            el('div', { class: `feedback ${correct ? 'ok' : 'bad'}` }, [
              el('strong', { text: correct ? t('drill.correct') : t('drill.incorrect') }),
              correct ? null : el('p', { class: 'small', text: `${t('drill.yourAnswer')}: ${chosen?.text || '—'}` }),
              el('p', { class: 'small', text: `${t('drill.correctAnswer')}: ${answer?.text || '—'}` }),
            ]),
          );
          if (q.explanation?.transcript_text) view.transcriptButton.hidden = false;
        }

        checkButton.remove();
        nextButton.hidden = false;
      },
      'btn btn-primary',
    );
    checkButton.disabled = true;

    const nextButton = button(isPassage ? t('drill.nextPassage') : t('drill.next'), advance, 'btn btn-primary');
    nextButton.hidden = true;

    const passageBlock = isPassage
      ? card('passage-card', [
          el('div', { class: 'row between' }, [
            el('strong', { class: 'small', text: t('drill.passageUnit') }),
            el('span', { class: 'muted small', text: sessionLabel({
              year: Number(String(first.exam_id).slice(0, 4)),
              month: Number(String(first.exam_id).slice(4)),
            }) }),
          ]),
          unit.passage.images?.length
            ? el('p', { class: 'image-note small muted', text: `🖼 ${unit.passage.images.length} image(s) — not bundled` })
            : null,
          createRichText(unit.passage.text_html, 'rich-text passage-text'),
        ])
      : null;

    body.replaceChildren(
      el('div', { class: 'row between drill-unit-head' }, [
        el('span', { class: 'pill', text: `${isPassage ? t('drill.passageUnit') : t('drill.question')} ${index + 1}/${batch.length}` }),
        el('span', { class: 'muted small', text: sessionLabel({
          year: Number(String(first.exam_id).slice(0, 4)),
          month: Number(String(first.exam_id).slice(4)),
        }) }),
      ]),
      passageBlock,
      el('p', { class: 'hint muted small', text: t(isPassage && unit.questions.length > 1 ? 'drill.answerAll' : 'drill.tapChoice') }),
      ...questionViews.map((view) => view.cardEl),
      el('div', { class: 'drill-actions' }, [checkButton, nextButton]),
    );
  }

  await nextBatch();
  renderStep();
  return root;
}
