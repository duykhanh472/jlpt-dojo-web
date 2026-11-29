// prompt_html comes from scraped exam archives. Render an allow-list of tags
// through DOM APIs so no scripts, attributes or event handlers can slip in.
const ALLOWED = new Set(['U', 'B', 'STRONG', 'I', 'EM', 'BR', 'P', 'SPAN', 'OL', 'UL', 'LI']);

function copyNode(node, target) {
  if (node.nodeType === Node.TEXT_NODE) {
    target.appendChild(document.createTextNode(node.textContent || ''));
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return;

  if (!ALLOWED.has(node.tagName)) {
    for (const child of node.childNodes) copyNode(child, target);
    return;
  }

  const el = document.createElement(node.tagName.toLowerCase());
  for (const child of node.childNodes) copyNode(child, el);
  target.appendChild(el);
}

export function renderRichText(target, html) {
  const parsed = new DOMParser().parseFromString(`<div>${html || ''}</div>`, 'text/html');
  const fragment = document.createDocumentFragment();
  for (const child of parsed.body.firstElementChild?.childNodes || []) {
    copyNode(child, fragment);
  }
  target.replaceChildren(fragment);
  return target;
}

export function createRichText(html, className = '') {
  const el = document.createElement('div');
  if (className) el.className = className;
  return renderRichText(el, html);
}

export function escapeText(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[ch]);
}
