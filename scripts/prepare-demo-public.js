/**
 * Copy only chrome assets needed for a sample-only demo build.
 * Photos and other non-sample public files stay out.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(ROOT, "public");
const DEST = path.join(ROOT, ".cache", "demo-public");

const COPY_FILES = [
  "skeleton.css",
  "favicon.svg",
  "favicon.ico",
  "favicon-96x96.png",
  "apple-touch-icon.png",
  "site.webmanifest",
  "web-app-manifest-192x192.png",
  "web-app-manifest-512x512.png",
  "_redirects",
];

function copyFile(rel) {
  const from = path.join(SRC, rel);
  if (!fs.existsSync(from)) return;
  const to = path.join(DEST, rel);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
}

function main() {
  fs.rmSync(DEST, { recursive: true, force: true });
  fs.mkdirSync(DEST, { recursive: true });
  for (const file of COPY_FILES) copyFile(file);
  fs.cpSync(path.join(SRC, "scripts"), path.join(DEST, "scripts"), { recursive: true });
  fs.writeFileSync(path.join(DEST, "robots.txt"), "User-agent: *\nDisallow: /\n", "utf8");
  console.log(`Prepared demo public assets in ${path.relative(ROOT, DEST)}`);
}

main();
