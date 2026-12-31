/**
 * HTML / URL / XML escaping and sanitization for the static build and feeds.
 * sanitizeHtml uses sanitize-html, a parser-based allowlist. safeUrl stays the
 * scheme check used by the sanitizer and by callers that only need a URL.
 */

import sanitize from "sanitize-html";

export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function escapeXml(value) {
  return escapeHtml(value);
}

/**
 * Allow only relative paths and http(s)/mailto/fragment URLs.
 */
export function safeUrl(url) {
  const trimmed = String(url ?? "").trim();
  if (!trimmed) return "#";

  const normalized = trimmed.replace(/[\u0000-\u001F\u007F\s]+/g, "");
  const lower = normalized.toLowerCase();

  if (
    lower.startsWith("javascript:") ||
    lower.startsWith("vbscript:") ||
    lower.startsWith("data:")
  ) {
    return "#";
  }

  if (
    /^(https?:|mailto:|#|\/|\.\/|\.\.\/)/i.test(trimmed) ||
    !/^[a-z][a-z0-9+.-]*:/i.test(trimmed)
  ) {
    return trimmed;
  }

  return "#";
}

const ALLOWED_TAGS = [
  "a",
  "aside",
  "blockquote",
  "br",
  "button",
  "code",
  "div",
  "em",
  "figcaption",
  "figure",
  "form",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "hr",
  "img",
  "input",
  "label",
  "li",
  "ol",
  "option",
  "p",
  "pre",
  "section",
  "select",
  "span",
  "strong",
  "sub",
  "sup",
  "table",
  "tbody",
  "td",
  "textarea",
  "th",
  "thead",
  "tr",
  "ul",
  "video",
];

const ALLOWED_ATTRIBUTES = {
  a: [
    "href",
    "name",
    "id",
    "class",
    "style",
    "target",
    "rel",
    "aria-describedby",
    "aria-label",
    "data-footnote-ref",
    "data-footnote-backref",
  ],
  aside: ["class", "style"],
  blockquote: ["class", "style"],
  button: ["type", "class", "style"],
  code: ["class", "style"],
  div: ["class", "style", "id"],
  figure: ["class", "style"],
  figcaption: ["class", "style"],
  form: ["id", "class", "style", "action", "method"],
  h2: ["class", "style", "id"],
  h3: ["class", "style", "id"],
  h4: ["class", "style", "id"],
  h5: ["class", "style", "id"],
  h6: ["class", "style", "id"],
  img: ["src", "alt", "class", "style", "width", "height"],
  input: [
    "type",
    "class",
    "style",
    "id",
    "name",
    "placeholder",
    "required",
    "checked",
    "value",
    "tabindex",
    "autocomplete",
  ],
  label: ["for", "class", "style"],
  li: ["class", "style", "id"],
  ol: ["class", "style"],
  option: ["value", "selected"],
  p: ["class", "style"],
  pre: ["class", "style"],
  section: ["class", "style", "id", "data-footnotes"],
  select: ["class", "style", "id", "name", "required"],
  span: ["class", "style"],
  table: ["class", "style"],
  td: ["class", "style", "colspan", "rowspan"],
  textarea: ["class", "style", "id", "name", "required"],
  th: ["class", "style", "colspan", "rowspan"],
  ul: ["class", "style"],
  video: ["controls", "src", "class", "style"],
  "*": ["class", "id"],
};

function safeStyle(style) {
  const value = String(style ?? "");
  if (/javascript:|vbscript:|expression\s*\(|url\s*\(/i.test(value)) return "";
  return value;
}

/**
 * Keep approved markup only. Unsafe URLs are rewritten with safeUrl.
 */
export function sanitizeHtml(html) {
  return sanitize(String(html ?? ""), {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: ALLOWED_ATTRIBUTES,
    allowedSchemes: ["http", "https", "mailto"],
    allowedSchemesByTag: {
      img: ["http", "https"],
      video: ["http", "https"],
    },
    allowProtocolRelative: false,
    transformTags: {
      "*": (tagName, attribs) => {
        const next = { ...attribs };
        if (next.href) next.href = safeUrl(next.href);
        if (next.src) next.src = safeUrl(next.src);
        if (next.action) next.action = safeUrl(next.action);
        if (next.style) next.style = safeStyle(next.style);
        return { tagName, attribs: next };
      },
    },
  });
}
