import assert from "node:assert/strict";
import test from "node:test";
import { mdxToHtml } from "../scripts/mdx.js";
import { markdownToHtml, renderContent } from "../scripts/markdown.js";
import { normalizeBase, stripBase, withBase } from "../scripts/site-config.js";

test("MDX Callout component renders to HTML", () => {
  const html = mdxToHtml(`# Sample

<Callout title="Heads up">Component body from MDX.</Callout>
`);

  assert.match(html, /mdx-callout/);
  assert.match(html, /Heads up/);
  assert.match(html, /Component body from MDX/);
  assert.doesNotMatch(html, /<Callout/i);
  assert.doesNotMatch(html, /<callout/i);
});

test("plain Markdown still renders without MDX components", () => {
  const html = markdownToHtml("Hello **world**.");
  assert.match(html, /<strong>world<\/strong>/);
  assert.equal(renderContent("Hello **world**.", "prose/example.md"), html);
});

test("existing pages/*.mdx files compile without throwing", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const dir = path.join(process.cwd(), "samples", "prose");
  const files = fs.readdirSync(dir).filter((name) => name.endsWith(".mdx"));
  assert.ok(files.length > 0, "expected sample MDX posts");
  for (const file of files) {
    const src = fs.readFileSync(path.join(dir, file), "utf8");
    const body = src.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "");
    const html = mdxToHtml(body);
    assert.ok(html.length > 0, `${file} compiled to empty HTML`);
  }
});

test("unknown MDX components throw instead of falling back", () => {
  assert.throws(() => mdxToHtml("<UnknownWidget>body</UnknownWidget>"), /UnknownWidget/);
});

test("MDX footnote label keeps a matching heading close tag", () => {
  const html = mdxToHtml("Hello[^1]\n\n[^1]: A footnote.\n");
  assert.match(html, /<h2 class="sr-only"[^>]*>[\s\S]*?<\/h2>/);
  assert.doesNotMatch(html, /<h2 class="sr-only"[^>]*>[\s\S]*?<\/h3>/);
});

test("MDX does not nest an autolink inside an existing anchor", () => {
  const html = mdxToHtml('<a href="mailto:sample@example.com">sample@example.com</a>');
  assert.equal((html.match(/<a\b/gi) || []).length, 1);
  assert.doesNotMatch(html, /<a\b[^>]*>\s*<a\b/i);
});

test("MDX Note does not wrap paragraph children in another paragraph", () => {
  const html = mdxToHtml("<Note>\n  A short note.\n</Note>\n");
  assert.match(html, /<div class="mdx-note">/);
  assert.doesNotMatch(html, /<p class="mdx-note"/);
  assert.doesNotMatch(html, /<div class="mdx-note">\s*<p>[\s\S]*<\/p>\s*<p>/);
});

test("base path helpers prefix and strip /writing/", () => {
  const base = normalizeBase("/writing");
  assert.equal(base, "/writing/");
  assert.equal(withBase("/", base), "/writing/");
  assert.equal(withBase("/about", base), "/writing/about");
  assert.equal(withBase("/writing/about", base), "/writing/about");
  assert.equal(withBase("/?tag=sample", base), "/writing/?tag=sample");
  assert.equal(stripBase("/writing/prose/paper-kites", base), "/prose/paper-kites");
  assert.equal(stripBase("/writing/", base), "/");
  assert.equal(withBase("/about", "/"), "/about");
});
