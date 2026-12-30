import fs from "node:fs";
import path from "node:path";

/**
 * Write contents only when missing or byte-different. Avoids mtime thrash.
 * @returns {boolean} true if the file was written
 */
export function writeFileIfChanged(filePath, contents) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  if (fs.existsSync(filePath)) {
    const existing = fs.readFileSync(filePath, "utf8");
    if (existing === contents) return false;
  }
  fs.writeFileSync(filePath, contents, "utf8");
  return true;
}
