import { t } from '../i18n/index.js';

export { createRichText, renderRichText } from '../domain/html.js';

// Tiny DOM helper — no framework, no template engine.
export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);

  // Allow el('div', [children...]) as a shorthand for el('div', {}, [children...]).
  if (Array.isArray(attrs)) {
    children = attrs;
    attrs = {};
  }

  for (const [key, value] of Object.entries(attrs)) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = String(value);
    else if (key === 'on') {
      for (const [event, handler] of Object.entries(value)) node.addEventListener(event, handler);
    } else if (/^on[A-Z]/.test(key)) {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key.startsWith('aria-') || key.startsWith('data-') || key === 'role') {
      node.setAttribute(key, String(value));
    } else if (key in node) {
      try {
        node[key] = value;
      } catch {
        node.setAttribute(key, String(value));
      }
    } else {
      node.setAttribute(key, String(value));
    }
  }

  const list = Array.isArray(children) ? children : [children];
  for (const child of list) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

export function button(label, onClick, className = 'btn') {
  return el('button', { type: 'button', class: className, text: label, onClick });
}

export function card(className, children) {
  return el('section', { class: `card ${className || ''}`.trim() }, children);
}

export function header(title, subtitle) {
  return el('header', { class: 'page-header' }, [
    el('h1', { text: title }),
    subtitle ? el('p', { class: 'muted', text: subtitle }) : null,
  ]);
}

export function pill(text, className = '') {
  return el('span', { class: `pill ${className}`.trim(), text });
}

export function progressBar(ratio) {
  const wrap = el('div', { class: 'progress', role: 'progressbar' });
  const fill = el('div', { class: 'progress-fill' });
  fill.style.width = `${Math.min(100, Math.max(0, ratio * 100))}%`;
  wrap.append(fill);
  return wrap;
}

export function emptyState(message) {
  return el('div', { class: 'empty-state', text: message });
}

export function loadingView() {
  return el('div', { class: 'state-view', text: t('common.loading') });
}

export function errorView(error, onRetry) {
  const retry = onRetry ? button(t('common.retry'), onRetry, 'btn btn-small') : null;
  return el('div', { class: 'state-view error-view' }, [
    el('p', { text: t('common.error') }),
    el('small', { class: 'muted', text: String(error?.message || error || '') }),
    retry,
  ]);
}

let toastTimer = null;
export function toast(message) {
  const host = document.getElementById('toast');
  if (!host) return;
  host.textContent = message;
  host.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => host.classList.remove('visible'), 2200);
}

export function confirm(message) {
  return window.confirm(message);
}

export function levelBadge(level) {
  return el('span', { class: `level-badge level-${level.toLowerCase()}`, text: level });
}
