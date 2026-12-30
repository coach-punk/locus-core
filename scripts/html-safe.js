/**
 * HTML / URL / XML escaping and sanitization for the static build and feeds.
 */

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

/**
 * Strip dangerous tags/handlers and rewrite unsafe URLs in HTML.
 * Keeps common content + contact-form markup intact.
 */
export function sanitizeHtml(html) {
  let out = String(html ?? "");

  out = out.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
  out = out.replace(
    /<\/?(script|iframe|object|embed|link|meta|base|svg|math|template)\b[^>]*>/gi,
    "",
  );
  out = out.replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "");
  out = out.replace(
    /\s(href|src|action|formaction|poster|xlink:href)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/gi,
    (_match, attr, _quoted, doubleQuoted, singleQuoted, bare) => {
      const raw = doubleQuoted ?? singleQuoted ?? bare ?? "";
      return ` ${attr}="${escapeHtml(safeUrl(raw))}"`;
    },
  );

  return out;
}
