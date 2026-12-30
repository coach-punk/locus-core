/**
 * Preserve uncommitted edits in generated files across a build restore.
 */

import { execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const GENERATED_PATHS = [
  "index.html",
  "index.md",
  "log.md",
  "rss.xml",
  "sitemap.xml",
  "public/home.json",
  "public/pages.json",
  "public/posts.json",
  "public/rss.xml",
  "public/sitemap.xml",
  "pages/year",
];

function dirtyGeneratedPaths(root) {
  const output = execSync(`git status --porcelain -- ${GENERATED_PATHS.join(" ")}`, {
    cwd: root,
    encoding: "utf8",
  });
  return output
    .split("\n")
    .map((line) => line.slice(3).trim())
    .filter(Boolean);
}

export function snapshotDirtyGenerated(root) {
  const dirty = dirtyGeneratedPaths(root);
  if (dirty.length === 0) return null;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "locus-generated-"));
  for (const rel of dirty) {
    const from = path.join(root, rel);
    if (!fs.existsSync(from)) continue;
    const to = path.join(dir, rel);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.cpSync(from, to, { recursive: true });
  }
  return { dir, dirty };
}

export function restoreGenerated(root, snapshot) {
  const tracked = execSync(
    "git ls-files -- index.html index.md log.md rss.xml sitemap.xml public/home.json public/pages.json public/posts.json public/rss.xml public/sitemap.xml pages/year",
    {
      cwd: root,
      encoding: "utf8",
    },
  )
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  if (tracked.length > 0) {
    execSync(`git checkout -- ${tracked.join(" ")}`, { stdio: "inherit", cwd: root });
  }
  if (!snapshot) return;
  for (const rel of snapshot.dirty) {
    const from = path.join(snapshot.dir, rel);
    if (!fs.existsSync(from)) continue;
    const to = path.join(root, rel);
    fs.rmSync(to, { recursive: true, force: true });
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.cpSync(from, to, { recursive: true });
  }
  fs.rmSync(snapshot.dir, { recursive: true, force: true });
}
