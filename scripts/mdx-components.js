/**
 * Small MDX components available to trusted author content.
 * These render to static HTML at build time.
 */

import { jsx, jsxs } from "./jsx-html-runtime.js";

export function Callout({ title, children }) {
  const heading = title ? jsx("strong", { className: "mdx-callout-title", children: title }) : null;
  return jsxs("aside", {
    className: "mdx-callout",
    children: [heading, children],
  });
}

export function Note({ children }) {
  return jsx("div", {
    className: "mdx-note",
    children,
  });
}

export const mdxComponents = {
  Callout,
  Note,
};
