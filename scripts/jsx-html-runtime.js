/**
 * Minimal JSX runtime that serializes MDX to static HTML.
 * MDX is treated as trusted author content and evaluated at build time.
 */

import { escapeHtml } from "./html-safe.js";

export const Fragment = Symbol.for("locus.mdx.fragment");

const VOID_TAGS = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr",
]);

const ATTR_MAP = {
  className: "class",
  htmlFor: "for",
  tabIndex: "tabindex",
  autoComplete: "autocomplete",
  readOnly: "readonly",
  maxLength: "maxlength",
  cellPadding: "cellpadding",
  cellSpacing: "cellspacing",
  colSpan: "colspan",
  rowSpan: "rowspan",
};

function flatten(children) {
  if (children == null || children === false || children === true) return "";
  if (Array.isArray(children)) return children.map(flatten).join("");
  if (typeof children === "object" && children.__html != null) return String(children.__html);
  return escapeHtml(children);
}

function serializeStyle(value) {
  if (!value) return "";
  if (typeof value === "string") return value;
  if (typeof value !== "object") return String(value);
  return Object.entries(value)
    .filter(([, v]) => v != null && v !== false)
    .map(([key, v]) => {
      const cssKey = key.replace(/[A-Z]/g, (ch) => `-${ch.toLowerCase()}`);
      return `${cssKey}: ${v}`;
    })
    .join("; ");
}

function serializeAttrs(props) {
  const attrs = [];
  for (const [rawName, rawValue] of Object.entries(props)) {
    if (rawName === "children" || rawName === "key" || rawName === "ref") continue;
    if (rawValue == null || rawValue === false) continue;
    if (typeof rawValue === "function") continue;

    const name = ATTR_MAP[rawName] || rawName;
    if (rawName === "style") {
      const style = serializeStyle(rawValue);
      if (style) attrs.push(`style="${escapeHtml(style)}"`);
      continue;
    }
    if (rawValue === true) {
      attrs.push(name);
      continue;
    }
    attrs.push(`${name}="${escapeHtml(rawValue)}"`);
  }
  return attrs.length ? ` ${attrs.join(" ")}` : "";
}

function renderElement(type, props = {}) {
  if (type === Fragment) return flatten(props.children);
  if (typeof type === "function") {
    return flatten(type(props));
  }

  const tag = String(type);
  const open = `<${tag}${serializeAttrs(props)}>`;
  if (VOID_TAGS.has(tag)) return open;
  return `${open}${flatten(props.children)}</${tag}>`;
}

export function jsx(type, props) {
  return { __html: renderElement(type, props || {}) };
}

export const jsxs = jsx;
export const jsxDEV = jsx;

export function vnodeToHtml(node) {
  return flatten(node);
}
