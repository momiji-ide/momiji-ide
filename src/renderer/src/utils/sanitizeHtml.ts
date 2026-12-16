// Allowlist HTML sanitizer for rendering untrusted markup (markdown previews of
// files the user opened, which may come from any repo).
//
// Why this matters here: the renderer has window.api (fs + process.run), so a
// single <img onerror=...> in a README would be code execution on the user's
// machine, not just a web XSS. Anything not on the allowlist is dropped.

const ALLOWED_TAGS = new Set([
  'a', 'abbr', 'b', 'blockquote', 'br', 'button', 'caption', 'code', 'col', 'colgroup',
  'dd', 'del', 'details', 'div', 'dl', 'dt', 'em', 'figcaption', 'figure',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'i', 'img', 'input', 'ins', 'kbd',
  'li', 'mark', 'ol', 'p', 'pre', 'q', 's', 'samp', 'small', 'span', 'strike',
  'strong', 'sub', 'summary', 'sup', 'table', 'tbody', 'td', 'tfoot', 'th',
  'thead', 'tr', 'u', 'ul',
])

// Removed together with their contents (everything else unknown is unwrapped,
// keeping its text).
const DROP_WITH_CONTENT = new Set([
  'script', 'style', 'iframe', 'frame', 'frameset', 'object', 'embed', 'applet',
  'link', 'meta', 'base', 'form', 'textarea', 'select', 'option', 'svg', 'math',
  'template', 'noscript', 'webview', 'portal', 'audio', 'video', 'source', 'track',
])

const ALLOWED_ATTRS = new Set([
  'align', 'alt', 'checked', 'class', 'colspan', 'data-code', 'disabled', 'height',
  'href', 'id', 'open', 'rel', 'rowspan', 'src', 'start', 'style', 'target',
  'title', 'type', 'width',
])

function isSafeUrl(value: string, attr: 'href' | 'src'): boolean {
  const v = value.trim().replace(/[\u0000-\u001F\u007F\s]+/g, '')
  if (v === '' || v.startsWith('#')) return true
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(v)?.[1]?.toLowerCase()
  if (!scheme) return true // relative URL
  if (scheme === 'http' || scheme === 'https') return true
  if (attr === 'href' && scheme === 'mailto') return true
  if (attr === 'src' && /^data:image\/(png|gif|jpe?g|webp|avif|bmp);/i.test(v)) return true
  return false
}

function cleanNode(node: Node): void {
  for (const child of Array.from(node.childNodes)) {
    if (child.nodeType === Node.COMMENT_NODE) { child.remove(); continue }
    if (child.nodeType !== Node.ELEMENT_NODE) continue

    const el = child as Element
    const tag = el.tagName.toLowerCase()

    if (DROP_WITH_CONTENT.has(tag)) { el.remove(); continue }
    if (!ALLOWED_TAGS.has(tag)) {
      cleanNode(el)
      el.replaceWith(...Array.from(el.childNodes))
      continue
    }

    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase()
      const value = attr.value
      let keep = ALLOWED_ATTRS.has(name)
      if (keep && (name === 'href' || name === 'src')) keep = isSafeUrl(value, name)
      if (keep && name === 'style') keep = !/url\s*\(|expression\s*\(|@import|behavior\s*:/i.test(value)
      if (!keep) el.removeAttribute(attr.name)
    }

    if (tag === 'input') {
      // Only GFM task-list checkboxes, never interactive.
      if ((el.getAttribute('type') ?? '').toLowerCase() !== 'checkbox') { el.remove(); continue }
      el.setAttribute('disabled', '')
    }
    if (tag === 'button') el.setAttribute('type', 'button')
    if (tag === 'a' && el.getAttribute('target') === '_blank') el.setAttribute('rel', 'noopener noreferrer')

    cleanNode(el)
  }
}

export function sanitizeHtml(html: string): string {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html')
  cleanNode(doc.body)
  return doc.body.innerHTML
}
