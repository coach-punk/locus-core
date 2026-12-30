/**
 * Run a command, then restore generated repo files so demo/writing builds
 * do not leave prefixed or sample output in the working tree.
 */

import { execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { restoreGenerated, snapshotDirtyGenerated } from "./generated-snapshot.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const command = process.argv.slice(2).join(" ");
if (!command) {
  throw new Error("Usage: node scripts/with-generated-restore.js <command>");
}

const snapshot = snapshotDirtyGenerated(ROOT);

try {
  execSync(command, { stdio: "inherit", cwd: ROOT, env: process.env, shell: true });
} finally {
  restoreGenerated(ROOT, snapshot);
}
