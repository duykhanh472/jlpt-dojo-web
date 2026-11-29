// Minimal hash router. Hash routing needs no server rewrite on GitHub Pages.
export function parseRoute(hash = location.hash) {
  const raw = String(hash || '').replace(/^#/, '');
  const [path, search = ''] = raw.split('?');
  const parts = path.split('/').filter(Boolean).map((p) => {
    try {
      return decodeURIComponent(p);
    } catch {
      return p;
    }
  });
  const query = new URLSearchParams(search);
  const [name, a, b] = parts;

  switch (name) {
    case undefined:
      return { name: 'home', query };
    case 'drill':
      return { name: 'drill', level: a, mondaiId: b, query };
    case 'listening':
      return { name: 'listening', level: a, examId: b, query };
    case 'exams':
      return { name: 'exams', level: a, query };
    case 'exam':
      return { name: 'exam', level: a, examId: b, query };
    case 'progress':
      return { name: 'progress', query };
    case 'settings':
      return { name: 'settings', query };
    default:
      return { name: 'notfound', query };
  }
}

export function go(path) {
  location.hash = `#${path.startsWith('/') ? path : `/${path}`}`;
}

export function routePath(route) {
  switch (route.name) {
    case 'drill':
      return `/drill/${route.level}/${route.mondaiId}${route.query.get('mode') ? `?mode=${route.query.get('mode')}` : ''}`;
    case 'listening':
      return `/listening/${route.level}/${route.examId}`;
    case 'exams':
      return `/exams/${route.level}`;
    case 'exam':
      return `/exam/${route.level}/${route.examId}`;
    case 'progress':
      return '/progress';
    case 'settings':
      return '/settings';
    default:
      return '/';
  }
}
