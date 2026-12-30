/**
 * Markdown → HTML via unified / remark / rehype.
 * Supports GFM (tables, task lists, strikethrough), footnotes, and reference links.
 */
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkRehype from "remark-rehype";
import rehypeRaw from "rehype-raw";
import rehypeStringify from "rehype-stringify";
import { visit } from "unist-util-visit";
import { sanitizeHtml } from "./html-safe.js";
import { mdxToHtml } from "./mdx.js";

const HEADING_MARGINS = {
  h2: "2rem",
  h3: "1.8rem",
  h4: "1.5rem",
  h5: "1.2rem",
  h6: "1rem",
};

/**
 * Strip MDX-ish noise so remaining content is markdown + HTML.
 */
function preprocessMdx(source) {
  return String(source ?? "")
    .replace(/{\/\*[\s\S]*?\*\/}/g, "")
    .replace(/^export\s+(?:function|const|let|var|default)[\s\S]*?\{[\s\S]*?^\}\s*(\r?\n|$)/gm, "")
    .replace(/^export\s+(?:function|const|let|var|default)[^\n;]*;?\s*(\r?\n|$)/gm, "")
    .replace(/\s*onSubmit=\{[\s\S]*?\}>/g, ">")
    .replace(/\s*onSubmit=\{[^}]*\}/g, "")
    .replace(/className=/g, "class=")
    .replace(/htmlFor=/g, "for=");
}

/**
 * Site layout already has an h1, so shift markdown headings down one level.
 */
function rehypeDemoteHeadings() {
  return (tree) => {
    visit(tree, "element", (node) => {
      const match = /^h([1-5])$/.exec(node.tagName);
      if (!match) return;

      const className = node.properties?.className;
      const classes = Array.isArray(className)
        ? className
        : String(className ?? "")
            .split(/\s+/)
            .filter(Boolean);
      // Keep a11y footnote labels as-is (remark-gfm emits h2.sr-only).
      if (classes.includes("sr-only")) return;

      const next = `h${Number(match[1]) + 1}`;
      node.tagName = next;
      const margin = HEADING_MARGINS[next];
      if (margin) {
        node.properties = node.properties || {};
        const existing = node.properties.style ? `${node.properties.style}; ` : "";
        node.properties.style = `${existing}margin-top: ${margin};`.trim();
      }
    });
  };
}

/**
 * Wrap standalone images in figure + figcaption (alt text).
 */
function rehypeImageFigures() {
  return (tree) => {
    visit(tree, "element", (node, index, parent) => {
      if (node.tagName !== "img" || !parent || typeof index !== "number") return;
      if (parent.tagName === "figure") return;

      const alt = String(node.properties?.alt ?? "");
      node.properties = node.properties || {};
      const existing = node.properties.style ? `${node.properties.style}; ` : "";
      node.properties.style =
        `${existing}max-width: 100%; border-radius: 8px; border: 1px solid var(--border);`.trim();

      const children = [node];
      if (alt) {
        children.push({
          type: "element",
          tagName: "figcaption",
          properties: {
            style: "font-size: 1.2rem; color: var(--text-muted); margin-top: 0.3rem;",
          },
          children: [{ type: "text", value: alt }],
        });
      }

      parent.children[index] = {
        type: "element",
        tagName: "figure",
        properties: { style: "margin: 1.5rem 0;" },
        children,
      };
    });
  };
}

/**
 * Light list spacing to match the previous hand-rolled converter.
 */
function rehypeListSpacing() {
  return (tree) => {
    visit(tree, "element", (node, _index, parent) => {
      if (node.tagName !== "ul" && node.tagName !== "ol") return;
      // Footnote lists already sit in a styled section.
      if (parent?.tagName === "section" && parent.properties?.className) {
        const className = parent.properties.className;
        const classes = Array.isArray(className)
          ? className
          : String(className).split(/\s+/).filter(Boolean);
        if (classes.includes("footnotes")) return;
      }
      node.properties = node.properties || {};
      const existing = node.properties.style ? `${node.properties.style}; ` : "";
      node.properties.style = `${existing}margin-left: 1.5rem; margin-bottom: 1.5rem;`.trim();
    });
  };
}

const processor = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkRehype, { allowDangerousHtml: true, clobberPrefix: "user-content-" })
  .use(rehypeRaw)
  .use(rehypeDemoteHeadings)
  .use(rehypeImageFigures)
  .use(rehypeListSpacing)
  .use(rehypeStringify, { allowDangerousHtml: true });

/**
 * Convert markdown (and light MDX leftovers) to sanitized HTML.
 */
export function markdownToHtml(md) {
  if (!md) return "";
  const prepared = preprocessMdx(md);
  const file = processor.processSync(prepared);
  return sanitizeHtml(String(file));
}

/**
 * Render a concept body. `.mdx` files compile components; `.md` stays Markdown.
 * @param {string} source
 * @param {string} [relPath]
 */
export function renderContent(source, relPath = "") {
  if (String(relPath).endsWith(".mdx")) return mdxToHtml(source);
  return markdownToHtml(source);
}
