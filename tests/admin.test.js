import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const ROOT = process.cwd();

function frontMatterKeys(file) {
  const src = fs.readFileSync(file, "utf8");
  const match = src.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return [];
  return match[1]
    .split("\n")
    .filter((line) => line && !line.startsWith(" ") && line.includes(":"))
    .map((line) => line.slice(0, line.indexOf(":")).trim());
}

test("admin config names the GitHub backend and editorial workflow", () => {
  const config = fs.readFileSync(path.join(ROOT, "admin", "config.yml"), "utf8");
  assert.match(config, /name: github/);
  assert.match(config, /repo: coach-punk\/locus-core/);
  assert.match(config, /publish_mode: editorial_workflow/);
  assert.match(config, /auth_methods: \[oauth\]/);
  assert.match(config, /base_url: https:\/\/\S+/);
  assert.doesNotMatch(config, /generationx\.dev\/writing\/admin/);
});

test("admin fields cover observed front matter keys", () => {
  const config = fs.readFileSync(path.join(ROOT, "admin", "config.yml"), "utf8");
  const keys = new Set();
  for (const dir of ["samples/pages", "samples/prose"]) {
    for (const name of fs.readdirSync(path.join(ROOT, dir))) {
      if (!/\.(md|mdx)$/.test(name)) continue;
      for (const key of frontMatterKeys(path.join(ROOT, dir, name))) keys.add(key);
    }
  }
  for (const key of keys) {
    assert.match(config, new RegExp(`name: ${key}\\b`), `missing field ${key}`);
  }
});

test("admin headers keep the OAuth popup opener and documented CSP sources", () => {
  const headers = fs.readFileSync(path.join(ROOT, "admin", "_headers"), "utf8");
  assert.match(headers, /Cross-Origin-Opener-Policy: same-origin-allow-popups/);
  assert.doesNotMatch(headers, /Cross-Origin-Opener-Policy: same-origin\n/);
  assert.match(headers, /frame-src blob:/);
  assert.match(headers, /manifest-src blob:/);
  assert.match(headers, /https:\/\/api\.github\.com/);
  assert.match(headers, /connect-src[^;]*https:\/\/\S+/);
});

test("site bodies default to raw source editing", () => {
  const config = fs.readFileSync(path.join(ROOT, "admin", "config.yml"), "utf8");
  const local = fs.readFileSync(path.join(ROOT, "admin", "config.local.yml"), "utf8");
  const bodies = [...config.matchAll(/name: body, widget: markdown(?:, modes: \[raw\])?/g)];
  assert.equal(bodies.length, 4);
  assert.equal(
    bodies.every((match) => match[0].includes("modes: [raw]")),
    true,
  );
  assert.match(local, /extension: mdx[\s\S]*modes: \[raw\]/);
});

test("sources keep object fields", () => {
  const config = fs.readFileSync(path.join(ROOT, "admin", "config.yml"), "utf8");
  assert.doesNotMatch(config, /name: sources, widget: list/);
  assert.match(config, /name: sources[\s\S]*name: id/);
  assert.match(config, /name: sources[\s\S]*name: resource/);
  assert.match(config, /name: sources[\s\S]*name: title/);
});

test("legacy tweet fields stay hidden without defaults", () => {
  const config = fs.readFileSync(path.join(ROOT, "admin", "config.yml"), "utf8");
  for (const key of ["tweet_id", "favorites", "episodes", "retweets"]) {
    assert.match(config, new RegExp(`name: ${key}, widget: hidden`));
    assert.doesNotMatch(config, new RegExp(`name: ${key}, widget: (string|number)`));
  }
});

test("local admin config stays on samples", () => {
  const config = fs.readFileSync(path.join(ROOT, "admin", "config.local.yml"), "utf8");
  assert.match(config, /name: test-repo/);
  assert.match(config, /folder: samples\/prose/);
  assert.doesNotMatch(config, /folder: prose\b/);
  assert.doesNotMatch(config, /folder: pages\b/);
});
