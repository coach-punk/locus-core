/**
 * Build the site for generationx.dev/writing/.
 * Restores generated repo files afterward. Does not deploy.
 */

import { execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const env = {
  ...process.env,
  LOCUS_BASE: "/writing/",
  LOCUS_SITE_URL: "https://generationx.dev",
};

execSync(
  'node scripts/with-generated-restore.js "pnpm build && node scripts/finish-writing-dist.js"',
  { stdio: "inherit", cwd: ROOT, env },
);
