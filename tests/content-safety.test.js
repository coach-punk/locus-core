import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { markdownToHtml } from "../scripts/markdown.js";
import { mdxToHtml } from "../scripts/mdx.js";
import { sanitizeHtml, safeUrl } from "../scripts/html-safe.js";

const ROOT = process.cwd();

function copyRepo(dest) {
  for (const name of fs.readdirSync(ROOT)) {
    if ([".git", "node_modules", "dist", "dist-demo", "admin-dist", ".cache"].includes(name))
      continue;
    fs.cpSync(path.join(ROOT, name), path.join(dest, name), { recursive: true });
  }
  fs.symlinkSync(path.join(ROOT, "node_modules"), path.join(dest, "node_modules"));
}

function withTempRepo(run) {
  const dest = fs.mkdtempSync(path.join(os.tmpdir(), "locus-safety-"));
  try {
    copyRepo(dest);
    run(dest);
  } finally {
    fs.rmSync(dest, { recursive: true, force: true });
  }
}

test("safeUrl still rejects javascript URLs", () => {
  assert.equal(safeUrl("javascript:alert(1)"), "#");
  assert.equal(safeUrl("/about"), "/about");
});

test("sanitizer drops script, handlers, javascript URLs, svg, srcdoc, and style tricks", () => {
  const dirty = [
    "<script>alert(1)</script>",
    '<img src="/x.png" onerror="alert(1)">',
    '<a href="javascript:alert(1)">x</a>',
    "<svg><script>alert(1)</script></svg>",
    "<math><mi>x</mi></math>",
    '<iframe srcdoc="<script>alert(1)</script>"></iframe>',
    '<p style="background:url(javascript:alert(1))">x</p>',
  ].join("");
  const clean = sanitizeHtml(dirty);
  assert.doesNotMatch(clean, /<script/i);
  assert.doesNotMatch(clean, /onerror/i);
  assert.doesNotMatch(clean, /javascript:/i);
  assert.doesNotMatch(clean, /<svg/i);
  assert.doesNotMatch(clean, /<math/i);
  assert.doesNotMatch(clean, /srcdoc/i);
  assert.doesNotMatch(clean, /<iframe/i);
  assert.match(markdownToHtml("Hello **world**."), /<strong>world<\/strong>/);
  assert.match(markdownToHtml("Note[^1]\n\n[^1]: Footnote text."), /data-footnote-ref/);
});

test("MDX rejects imports, exports, expressions, and unknown components", () => {
  assert.throws(() => mdxToHtml('import fs from "node:fs"\n\nHi'), /imports and exports/);
  assert.throws(() => mdxToHtml("export const x = 1\n\nHi"), /imports and exports/);
  assert.throws(() => mdxToHtml('{console.log("nope")}'), /expressions/);
  assert.throws(() => mdxToHtml("<Unknown>body</Unknown>"), /not approved/);
  assert.throws(() => mdxToHtml("<Callout title={name}>body</Callout>"), /static attributes/);
  const html = mdxToHtml('<Callout title="Heads up">Safe body.</Callout>');
  assert.match(html, /Safe body/);
});

test("a draft home page and draft posts stay out of published output", () => {
  withTempRepo((dest) => {
    const homePath = path.join(dest, "samples/pages/home.md");
    const postPath = path.join(dest, "samples/prose/2026-12-01-paper-kites.md");
    fs.writeFileSync(
      homePath,
      fs
        .readFileSync(homePath, "utf8")
        .replace("date: 2026-12-01\n", "date: 2026-12-01\ndraft: true\n"),
    );
    fs.writeFileSync(
      postPath,
      fs.readFileSync(postPath, "utf8").replace("draft: false\n", "draft: true\n"),
    );
    execSync("node scripts/build-okf.js", { cwd: dest, stdio: "pipe" });
    execSync("node scripts/build-pagefind.js", { cwd: dest, stdio: "pipe" });

    const homeJson = fs.readFileSync(path.join(dest, "public/home.json"), "utf8");
    const postsJson = fs.readFileSync(path.join(dest, "public/posts.json"), "utf8");
    const pagesJson = fs.readFileSync(path.join(dest, "public/pages.json"), "utf8");
    const indexHtml = fs.readFileSync(path.join(dest, "index.html"), "utf8");
    const rss = fs.readFileSync(path.join(dest, "public/rss.xml"), "utf8");
    assert.doesNotMatch(homeJson, /Sample writing desk/);
    assert.doesNotMatch(postsJson, /paper-kites/);
    assert.doesNotMatch(pagesJson, /year\/2026-12[\s\S]*paper-kites/);
    assert.doesNotMatch(indexHtml, /Sample writing desk/);
    assert.doesNotMatch(rss, /paper-kites/);

    const corpus = path.join(dest, ".cache/pagefind-corpus");
    const corpusText = fs
      .readdirSync(corpus, { recursive: true })
      .map((name) => {
        const file = path.join(corpus, String(name));
        return fs.statSync(file).isFile() ? fs.readFileSync(file, "utf8") : "";
      })
      .join("\n");
    assert.doesNotMatch(corpusText, /Sample writing desk/);
    assert.doesNotMatch(corpusText, /thermos of tea/);
  });
});

test("a month with no published posts does not keep a stale archive", () => {
  withTempRepo((dest) => {
    execSync("node scripts/build-okf.js", { cwd: dest, stdio: "pipe" });
    const archive = path.join(dest, ".cache/year/2026-12.md");
    assert.equal(fs.existsSync(archive), true);
    for (const rel of [
      "samples/prose/2026-12-01-paper-kites.md",
      "samples/prose/2026-12-08-night-bus.md",
      "samples/prose/2026-12-15-mdx-callout.mdx",
    ]) {
      const file = path.join(dest, rel);
      const text = fs.readFileSync(file, "utf8");
      fs.writeFileSync(
        file,
        text.includes("draft:")
          ? text.replace(/draft: false/, "draft: true")
          : text.replace("---\n", "---\ndraft: true\n"),
      );
    }
    execSync("node scripts/build-okf.js", { cwd: dest, stdio: "pipe" });
    assert.equal(fs.existsSync(archive), false);
    const pages = JSON.parse(fs.readFileSync(path.join(dest, "public/pages.json"), "utf8"));
    assert.equal(
      pages.some((page) => String(page.slug).startsWith("year/")),
      false,
    );
    const postsJson = fs.readFileSync(path.join(dest, "public/posts.json"), "utf8");
    assert.doesNotMatch(postsJson, /paper-kites|night-bus|mdx-callout/);
  });
});
