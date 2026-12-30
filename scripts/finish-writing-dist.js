/**
 * Apply writing-worker headers, robots rules, and /writing/ URL prefixes.
 * Does not deploy.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { prefixHtmlUrls } from "./site-config.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST = path.resolve(ROOT, process.env.LOCUS_DIST || "dist");
const BASE = "/writing/";

function main() {
  if (!fs.existsSync(DIST)) {
    throw new Error(
      `${path.relative(ROOT, DIST)}/ is missing — run the writing or demo build first`,
    );
  }

  const indexPath = path.join(DIST, "index.html");
  if (fs.existsSync(indexPath)) {
    let html = prefixHtmlUrls(fs.readFileSync(indexPath, "utf8"), BASE);
    if (!html.includes("<pagefind-config")) {
      html = html.replace(
        "<pagefind-modal>",
        `<pagefind-config bundle-path="${BASE}pagefind/" base-url="/"></pagefind-config>\n          <pagefind-modal>`,
      );
    }
    fs.writeFileSync(indexPath, html, "utf8");
  }

  fs.copyFileSync(path.join(ROOT, "writing", "_headers"), path.join(DIST, "_headers"));
  fs.writeFileSync(path.join(DIST, "robots.txt"), "User-agent: *\nDisallow: /\n", "utf8");
  const manifestPath = path.join(DIST, "site.webmanifest");
  if (fs.existsSync(manifestPath)) {
    const manifest = fs.readFileSync(manifestPath, "utf8").replaceAll('"/', '"/writing/');
    fs.writeFileSync(manifestPath, manifest, "utf8");
  }
  console.log(
    `Applied writing prefixes, _headers, and noindex robots.txt to ${path.relative(ROOT, DIST)}/`,
  );
}

main();
