/**
 * Build a separate admin output. Does not deploy.
 * Default local output uses the sample-only config.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(ROOT, "node_modules", "@sveltia", "cms", "npm");
const OUT = path.join(ROOT, "admin-dist");
const LOCAL = process.env.LOCUS_ADMIN_PROFILE !== "site";

function copyTree(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    if (entry.name.endsWith(".map")) continue;
    const src = path.join(from, entry.name);
    const dest = path.join(to, entry.name);
    if (entry.isDirectory()) copyTree(src, dest);
    else fs.copyFileSync(src, dest);
  }
}

function main() {
  if (!fs.existsSync(SRC)) {
    throw new Error("@sveltia/cms is missing. Run pnpm install.");
  }
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  copyTree(SRC, OUT);
  fs.copyFileSync(path.join(SRC, "index.js"), path.join(OUT, "sveltia-cms.js"));
  fs.copyFileSync(path.join(ROOT, "admin", "index.html"), path.join(OUT, "index.html"));
  fs.copyFileSync(path.join(ROOT, "admin", "_headers"), path.join(OUT, "_headers"));
  const configName = LOCAL ? "config.local.yml" : "config.yml";
  const configText = fs.readFileSync(path.join(ROOT, "admin", configName), "utf8");
  if (!LOCAL && /YOUR_AUTHENTICATOR_HOST/.test(configText)) {
    throw new Error("Production admin config still contains the placeholder authenticator host");
  }
  fs.writeFileSync(path.join(OUT, "config.yml"), configText);
  fs.writeFileSync(path.join(OUT, "robots.txt"), "User-agent: *\nDisallow: /\n", "utf8");
  console.log(`Built admin output in admin-dist/ using ${configName}`);
}

main();
