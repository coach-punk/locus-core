/**
 * Compile trusted MDX author content to sanitized static HTML.
 */

import { evaluateSync } from "@mdx-js/mdx";
import remarkGfm from "remark-gfm";
import { escapeHtml, sanitizeHtml } from "./html-safe.js";
import { mdxComponents } from "./mdx-components.js";
import * as runtime from "./jsx-html-runtime.js";

const HEADING_MARGINS = {
  h2: "2rem",
  h3: "1.8rem",
  h4: "1.5rem",
  h5: "1.2rem",
  h6: "1rem",
};

function demoteHeadingTags(html) {
  const keptLevels = [];
  return String(html).replace(/<(\/?)h([1-6])(\s[^>]*)?>/gi, (match, slash, level, rest = "") => {
    if (slash) {
      if (keptLevels.at(-1) === level) {
        keptLevels.pop();
        return match;
      }
      const n = Number(level);
      const next = n < 6 ? n + 1 : 6;
      return `</h${next}>`;
    }
    if (/\bsr-only\b/.test(rest)) {
      keptLevels.push(level);
      return match;
    }
    const n = Number(level);
    if (n >= 6) return match;
    const next = n + 1;
    const margin = HEADING_MARGINS[`h${next}`];
    if (!margin) return `<h${next}${rest}>`;
    if (/\sstyle=/.test(rest)) return `<h${next}${rest}>`;
    return `<h${next}${rest} style="margin-top: ${margin};">`;
  });
}

function unwrapNestedAnchors(html) {
  return String(html).replace(/<a\b([^>]*)>\s*<a\b[^>]*>([\s\S]*?)<\/a>\s*<\/a>/gi, "<a$1>$2</a>");
}

function addListSpacing(html) {
  return String(html).replace(/<(ul|ol)(\s[^>]*)?>/gi, (match, tag, rest = "") => {
    if (/\sstyle=/.test(rest)) return match;
    return `<${tag}${rest} style="margin-left: 1.5rem; margin-bottom: 1.5rem;">`;
  });
}

function wrapStandaloneImages(html) {
  return String(html).replace(/<img\b([^>]*)>/gi, (match, attrs) => {
    const altMatch = /\balt=(["'])(.*?)\1/i.exec(attrs);
    const alt = altMatch ? altMatch[2] : "";
    const styled = /\bstyle=/.test(attrs)
      ? `<img${attrs}>`
      : `<img${attrs} style="max-width: 100%; border-radius: 8px; border: 1px solid var(--border);">`;
    const caption = alt
      ? `<figcaption style="font-size: 1.2rem; color: var(--text-muted); margin-top: 0.3rem;">${escapeHtml(alt)}</figcaption>`
      : "";
    return `<figure style="margin: 1.5rem 0;">${styled}${caption}</figure>`;
  });
}

/**
 * Convert MDX (Markdown + components) to sanitized HTML.
 * @param {string} source
 */
const APPROVED_COMPONENTS = new Set(["Callout", "Note"]);

/**
 * Reject MDX that can run code or use components outside the approved set.
 * Plain Markdown, static attributes, and Callout/Note are allowed.
 * @param {string} source
 */
export function assertSafeMdx(source) {
  const text = String(source ?? "");
  if (/^\s*(import|export)\s/m.test(text)) {
    throw new Error("MDX imports and exports are not allowed");
  }
  if (/<\s*\/?\s*(script|iframe|object|embed|svg|math)\b/i.test(text)) {
    throw new Error("MDX cannot include active HTML elements");
  }
  for (const match of text.matchAll(/<\/?([A-Z][A-Za-z0-9]*)\b([^>]*)>/g)) {
    const name = match[1];
    if (!APPROVED_COMPONENTS.has(name)) {
      throw new Error(`MDX component ${name} is not approved`);
    }
    if (/\{\s*[^}\s]/.test(match[2] || "")) {
      throw new Error(`MDX component ${name} only allows static attributes`);
    }
  }
  const withoutCode = text.replace(/```[\s\S]*?```/g, "").replace(/`[^`]*`/g, "");
  if (/\{[\s\S]*?\}/.test(withoutCode)) {
    throw new Error("MDX expressions are not allowed");
  }
}

export function mdxToHtml(source) {
  if (!source) return "";
  assertSafeMdx(source);
  const module = evaluateSync(String(source), {
    ...runtime,
    remarkPlugins: [remarkGfm],
    useMDXComponents: () => mdxComponents,
  });
  const rendered = module.default({ components: mdxComponents });
  const html = runtime.vnodeToHtml(rendered);
  return sanitizeHtml(
    addListSpacing(wrapStandaloneImages(unwrapNestedAnchors(demoteHeadingTags(html)))),
  );
}
