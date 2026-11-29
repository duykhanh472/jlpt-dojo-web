# JLPT Dojo — web app

A static, serverless web version of JLPT Dojo built with **plain HTML, CSS and JavaScript ES modules**. No framework, no bundler, no build step, no npm dependencies. Deploy the contents of this folder to any static host (e.g. GitHub Pages).

## Run locally

ES modules and `fetch` need HTTP, so open the folder through a small static server:

```bash
cd web-app
python3 -m http.server 8000
# visit http://localhost:8000
```

## Features

- Drills by Mondai (question pattern) for JLPT N1 / N2 / N3, plus random practice across all patterns.
- Reading and 文章の文法 are practised as whole passage units: the full passage with all of its questions on screen together.
- Normal mode (unanswered units), mistake review (latest attempt wrong), and shuffle.
- Timed mock exams per session with section toggles, passage-grouped navigation, answer sheet, scoring and review.
- Listening is practised as a whole exam section: one screen, one local audio file for the entire test (stored in IndexedDB), answer everything, then submit and review. Google Drive track links are available as a fallback.
- Progress overview, mistake list by pattern, and bookmarks.
- Vietnamese / English / Japanese UI, adjustable text size.

## Data

`data/` contains a one-time copy of the normalized JSON from the `data-master` project:

- `data/N{1,2,3}/by_mondai/` — drills grouped by question pattern
- `data/N{1,2,3}/by_exam/` — full exam sessions
- `data/metadata/` — pattern catalogs and the exam availability matrix
- `data/mondai_index.json` — question IDs per pattern, used to show progress without loading every question bank

No audio or image files are bundled. Missing illustrations are shown as placeholders, and listening transcripts are hidden until the question is answered.

## State

Preferences, progress, bookmarks and audio-source choices live in `localStorage` under `jlpt-dojo:v1`. Audio Blobs live in IndexedDB. Nothing is uploaded anywhere.
