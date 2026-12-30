import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { collectSearchRecords, renderCorpusHtml, urlToCorpusPath } from "./pagefind-corpus.js";
import { publicOutDir } from "./site-config.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC = publicOutDir(ROOT);
const CORPUS = path.join(ROOT, ".cache", "pagefind-corpus");
const OUT = path.join(PUBLIC, "pagefind");

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function rmrf(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
}

function writeCorpus(records) {
  rmrf(CORPUS);
  for (const record of records) {
    const filePath = urlToCorpusPath(record.url, CORPUS);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, renderCorpusHtml(record), "utf8");
  }
}

function main() {
  const home = readJson(path.join(PUBLIC, "home.json"));
  const pages = readJson(path.join(PUBLIC, "pages.json"));
  const posts = readJson(path.join(PUBLIC, "posts.json"));
  const records = collectSearchRecords({ home, pages, posts });
  if (records.length === 0) {
    throw new Error("pagefind corpus is empty — run build-okf first");
  }
  writeCorpus(records);
  rmrf(OUT);
  execFileSync("pnpm", ["exec", "pagefind", "--site", CORPUS, "--output-path", OUT], {
    stdio: "inherit",
    cwd: ROOT,
    shell: process.platform === "win32",
  });
  if (!fs.existsSync(path.join(OUT, "pagefind-component-ui.js"))) {
    throw new Error("pagefind did not emit pagefind-component-ui.js");
  }
  if (!fs.existsSync(path.join(OUT, "pagefind-component-ui.css"))) {
    throw new Error("pagefind did not emit pagefind-component-ui.css");
  }
  console.log(`✅ Pagefind index: ${records.length} records → ${path.relative(ROOT, OUT)}`);
}

main();
