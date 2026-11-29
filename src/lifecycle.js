// Views can register a cleanup callback (timers, object URLs, listeners) that
// runs automatically before the next route is rendered.
let current = null;

export function setCleanup(fn) {
  current = typeof fn === 'function' ? fn : null;
}

export function runCleanup() {
  if (current) {
    try {
      current();
    } catch (err) {
      console.warn('cleanup failed', err);
    }
    current = null;
  }
}
