/**
 * Build dist-demo/ from fictional samples only, served under /writing/.
 * Restores generated repo files afterward. Does not deploy.
 */

import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { restoreGenerated, snapshotDirtyGenerated } from "./generated-snapshot.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST = path.join(ROOT, "dist");
const DEMO_DIST = path.join(ROOT, "dist-demo");
const env = {
  ...process.env,
  LOCUS_PROFILE: "demo",
  LOCUS_BASE: "/writing/",
  LOCUS_SITE_URL: "https://generationx.dev",
  LOCUS_DIST: "dist-demo",
};

function neutralizeDemoIndex() {
  const indexPath = path.join(DEMO_DIST, "index.html");
  let html = fs.readFileSync(indexPath, "utf8");
  html = html.replace(/&copy; 2026 Locus\./g, "&copy; 2026 Locus sample.");
  html = html.replace(/\s*<li>&rarr; <a href="\/writing\/humans\.txt">humans\.txt<\/a><\/li>/g, "");
  html = html.replace(/\s*<a href="\/writing\/humans\.txt">humans\.txt<\/a> &bull; /g, "");
  fs.writeFileSync(indexPath, html, "utf8");
}

const snapshot = snapshotDirtyGenerated(ROOT);

try {
  execSync("node scripts/prepare-demo-public.js", { stdio: "inherit", cwd: ROOT, env });
  execSync("node scripts/build-okf.js", { stdio: "inherit", cwd: ROOT, env });
  execSync("node scripts/build-pagefind.js", { stdio: "inherit", cwd: ROOT, env });
  execSync("vp build", { stdio: "inherit", cwd: ROOT, env });
  fs.rmSync(DEMO_DIST, { recursive: true, force: true });
  fs.renameSync(DIST, DEMO_DIST);
  fs.writeFileSync(path.join(DEMO_DIST, "DEMO_ONLY"), "demo\n", "utf8");
  execSync("node scripts/finish-writing-dist.js", { stdio: "inherit", cwd: ROOT, env });
  neutralizeDemoIndex();
} finally {
  restoreGenerated(ROOT, snapshot);
}
