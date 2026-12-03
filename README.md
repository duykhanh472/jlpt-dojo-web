# JLPT Dojo — web app

all data is retrieved from old dethitiengnhat.com archive

A static, serverless web version of JLPT Dojo built with **plain HTML, CSS and one classic JavaScript file**. No framework, no bundler, no build step, no npm dependencies. Deploy the contents of this folder to any static host (e.g. GitHub Pages).

## Run locally

The app loads JSON with `XMLHttpRequest`, so serve the folder through any static server:

```bash
cd web-app
python3 -m http.server 8000
# visit http://localhost:8000
```

## Runtime

`index.html` loads exactly one script:

```html
<script src="./app.js"></script>
```

`app.js` is the single ES3/ES5 runtime. It contains:

- the legacy core helpers (`loadJSON`, safe storage, events, `Date.now` fallback),
- the state store and in-memory JSON cache,
- inline Vietnamese / English / Japanese dictionaries,
- the hash router,
- the home, drill, exam, listening, progress and settings views.

`app.js` is the single source of truth. The former modern ES-module files have been archived outside the deploy root.

## Production layout

The deployable app is intentionally minimal:

```text
web-app/
├── index.html
├── styles.css
├── app.js
├── data/
└── README.md
```

Only these items need to be published. There is no build step and no runtime dependency.

## Features

- Drills by Mondai (question pattern) for JLPT N1 / N2 / N3, plus random practice across all patterns.
- Reading and 文章の文法 are practised as whole passage units: the full passage with all of its questions on screen together. Grouping uses the passage ID first, then normalized `text_html`, then `text_plain`, so by-mondai drills and by-exam sessions keep every sub-question attached to its passage.
- Reading-comprehension tables, `<center>` blocks, links and safe inline formatting are preserved by the rich-text renderer.
- Answers use real `<label><input type="radio">` controls, so keyboard and assistive-technology behaviour is standard.
- Normal mode (unanswered units), mistake review (latest attempt wrong), and shuffle.
- Timed mock exams per session with section toggles, passage-grouped navigation, answer sheet, scoring and review.
- Listening is practised as a whole exam section: one screen, one local audio file for the entire test, answer everything, then submit and review. Native `<audio>` is used when available, and every session also shows visible Google Drive / external-player links for legacy browsers.
- Progress overview, mistake list by pattern, and bookmarks.
- Vietnamese / English / Japanese UI, adjustable text size.

## Data

`data/` contains a one-time copy of the normalized JSON from the `data-master` project:

- `data/N{1,2,3}/by_mondai/` — drills grouped by question pattern
- `data/N{1,2,3}/by_exam/` — full exam sessions, with shared passages stored once in a top-level `passages` array and referenced by `passage_id`
- `data/metadata/` — pattern catalogs and the exam availability matrix
- `data/mondai_index.json` — question IDs per pattern, used to show progress without loading every question bank

The shipped JSON is deduplicated, pruned and minified. The one-off optimizer and its report are archived outside the deploy root, so the app itself has no data-build dependency. `loadExam()` still accepts legacy exam files with an embedded `passage` object.

No audio or image files are bundled. Missing illustrations are shown as placeholders, and listening transcripts are hidden until the question is answered.

## State

Preferences, progress, bookmarks and audio-source choices live in `localStorage` under `jlpt-dojo:v1`. If `localStorage` is unavailable, the app keeps state in memory for the current session. Nothing is uploaded anywhere. Audio files are not persisted between visits; use the Drive / external-player links, or pick a local file again.

## Legacy browser support

- Target syntax is ES3/ES5: `var`, function declarations, string concatenation, callback-based `XMLHttpRequest`.
- No `fetch`, promises, modules, arrows, template literals, optional chaining, `classList`, `dataset`, `replaceChildren`, `Map` or `Set`.
- `index.html` includes an IE `< 9` HTML5 element shiv and tri-lingual `<noscript>` fallback.
- `styles.css` is legacy-first and uses a clean paper-like academic theme: px sizing, tables and inline-block layout, no CSS Grid/Flexbox, custom properties, `rem`, `gap` or `aspect-ratio`.
- The masthead uses institutional navy `#003366`, the document is a centered white sheet on `#f4f5f7`, and typography prioritises `"MS PGothic"`, `"MS Gothic"`, Meiryo, `"Hiragino Kaku Gothic ProN"` and `"Yu Gothic"`.
- IE8 gets a functional shell; inline audio simply degrades to the visible external links.
