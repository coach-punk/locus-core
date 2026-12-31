import fs from "node:fs";
import path from "node:path";
import { classifyPath } from "./path-class.js";
import { contentDirs, normalizeBase, stripBase, yearArchiveDir } from "./site-config.js";

const ROOT_DIR = path.resolve(".");
const BASE = normalizeBase();

/**
 * Gather all valid resolvable routes and asset paths in Locus.
 */
export function getRegisteredRoutes() {
  const routes = new Map();

  // 1. Root & static documents
  routes.set("/", path.join(ROOT_DIR, "index.html"));
  routes.set("/index.html", path.join(ROOT_DIR, "index.html"));
  routes.set("/rss.xml", path.join(ROOT_DIR, "rss.xml"));
  routes.set("/sitemap.xml", path.join(ROOT_DIR, "sitemap.xml"));

  // 2. Public static assets (recursive)
  const publicDir = path.join(ROOT_DIR, "public");
  function walkPublic(dir, urlPrefix) {
    if (!fs.existsSync(dir)) return;
    for (const file of fs.readdirSync(dir)) {
      const full = path.join(dir, file);
      const urlPath = `${urlPrefix}/${file}`.replace(/\/+/g, "/");
      if (fs.statSync(full).isDirectory()) {
        walkPublic(full, urlPath);
      } else if (fs.statSync(full).isFile()) {
        routes.set(urlPath, full);
      }
    }
  }
  walkPublic(publicDir, "");

  // 3. Year month pages (pages/year/YYYY-MM.md); /archive/* aliases for old links
  const yearDir = yearArchiveDir(ROOT_DIR);
  if (fs.existsSync(yearDir)) {
    const yearFiles = fs.readdirSync(yearDir);
    for (const file of yearFiles) {
      if (file.endsWith(".md") || file.endsWith(".mdx")) {
        const baseName = file.replace(/\.(md|mdx)$/, "");
        const full = path.join(yearDir, file);
        routes.set(`/year/${baseName}`, full);
        routes.set(`/year/${baseName}/`, full);
        routes.set(`/archive/${baseName}`, full);
        routes.set(`/archive/${baseName}/`, full);
      }
    }
  }

  // Index aliases: /archive → pages/year.mdx (canonical /year from pages scan below)
  const yearIndex = path.join(ROOT_DIR, "pages/year.mdx");
  const yearIndexMd = path.join(ROOT_DIR, "pages/year.md");
  const yearIndexFile = fs.existsSync(yearIndex)
    ? yearIndex
    : fs.existsSync(yearIndexMd)
      ? yearIndexMd
      : null;
  if (yearIndexFile) {
    routes.set("/archive", yearIndexFile);
    routes.set("/archive/", yearIndexFile);
  }

  // 4. Pages & Prose concept documents
  const dirs = contentDirs();
  for (const dir of dirs) {
    const dirPath = path.join(ROOT_DIR, dir);
    if (!fs.existsSync(dirPath)) continue;

    const files = fs.readdirSync(dirPath);
    for (const file of files) {
      if (!file.endsWith(".md") && !file.endsWith(".mdx")) continue;
      const full = path.join(dirPath, file);
      const baseName = file.replace(/\.(md|mdx)$/, "");

      if (dir === "pages" || dir === "samples/pages") {
        routes.set(`/${baseName}`, full);
        if (baseName === "home") routes.set("/", full);
      }
      const publicDir = dir.replace(/^samples\//, "");
      routes.set(`/${publicDir}/${baseName}`, full);
      routes.set(`/${publicDir}/${file}`, full);
      routes.set(`${publicDir}/${file}`, full);
      routes.set(`/${dir}/${baseName}`, full);
      routes.set(`/${dir}/${file}`, full);
    }
  }

  return routes;
}

/**
 * Extract all links, hrefs, and image sources from a file.
 */
function extractLinks(filePath, content) {
  const links = [];

  // 1. href="..." or src="..."
  const attrRegex = /(?:href|src)=["']([^"']+)["']/g;
  let match;
  while ((match = attrRegex.exec(content)) !== null) {
    if (!match[1].includes("${")) {
      links.push({ raw: match[1], source: filePath });
    }
  }

  // 2. Markdown links: [text](target)
  const mdLinkRegex = /\[[^\]]*\]\(([^)]+)\)/g;
  while ((match = mdLinkRegex.exec(content)) !== null) {
    if (!match[1].includes("${")) {
      links.push({ raw: match[1], source: filePath });
    }
  }

  // 3. MDX / JS imports: import ... from './...'
  const importRegex = /import\s+[^;]*?from\s+["']([^"']+)["']/g;
  while ((match = importRegex.exec(content)) !== null) {
    links.push({ raw: match[1], source: filePath, isImport: true });
  }

  return links;
}

/**
 * 1. Check Routes: Ensure all internal references resolve to a real file.
 */
export function checkRoutes() {
  const routes = getRegisteredRoutes();
  const criticalBroken = [];
  const mediaWarnings = [];
  const scannedFiles = [];

  const scanDirs = ["templates", "pages", "prose", "samples", "public"];
  const allFiles = [path.join(ROOT_DIR, "index.html"), path.join(ROOT_DIR, "index.md")];

  function walkFiles(dir) {
    if (!fs.existsSync(dir)) return;
    for (const f of fs.readdirSync(dir)) {
      const full = path.join(dir, f);
      // Skip gitignored vendor bundles (e.g. public/pagefind/) — do not extractLinks
      if (classifyPath(full, ROOT_DIR) === "ignored") continue;
      if (fs.statSync(full).isDirectory()) {
        walkFiles(full);
      } else {
        allFiles.push(full);
      }
    }
  }

  for (const d of scanDirs) {
    walkFiles(path.join(ROOT_DIR, d));
  }

  for (const file of allFiles) {
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) continue;
    if (!/\.(html|md|mdx|js|css|json)$/.test(file)) continue;

    scannedFiles.push(file);
    const content = fs.readFileSync(file, "utf8");
    const links = extractLinks(file, content);

    for (const link of links) {
      const target = link.raw.trim();

      // Skip external links, anchor fragments, mailto, protocols
      if (
        !target ||
        target.startsWith("http://") ||
        target.startsWith("https://") ||
        target.startsWith("mailto:") ||
        target.startsWith("#")
      ) {
        continue;
      }

      // Optional / pending assets: media imports, archive months, or build-time pagefind bundle
      const linkPathname = stripBase(target.split("?")[0].split("#")[0], BASE);
      const isMediaAsset = target.includes("tweets_media") || target.includes("/images/");
      const isPendingArchive = /^\/?(?:archive|year)\/\d{4}-\d{2}\/?$/.test(linkPathname);
      const isOptionalPagefind =
        linkPathname === "/pagefind" || linkPathname.startsWith("/pagefind/");
      const isNonCritical = isMediaAsset || isPendingArchive || isOptionalPagefind;

      // Handle relative imports
      if (link.isImport || target.startsWith("./") || target.startsWith("../")) {
        const resolved = path.resolve(path.dirname(file), target);
        const exists =
          fs.existsSync(resolved) ||
          fs.existsSync(`${resolved}.js`) ||
          fs.existsSync(`${resolved}.mdx`) ||
          fs.existsSync(`${resolved}.md`);
        if (!exists) {
          if (isNonCritical) {
            mediaWarnings.push({
              target,
              source: path.relative(ROOT_DIR, file),
              reason: isOptionalPagefind
                ? "Pagefind bundle not built yet (run build:pagefind)"
                : isPendingArchive
                  ? "Archive month not generated yet"
                  : "Unresolved local media",
            });
          } else {
            criticalBroken.push({
              target,
              source: path.relative(ROOT_DIR, file),
              reason: "Unresolved local import",
            });
          }
        }
        continue;
      }

      // Normalize internal absolute paths (tolerate trailing slashes)
      const cleanPath =
        stripBase(target.split("?")[0].split("#")[0], BASE).replace(/\/+$/, "") || "/";
      const withSlash = cleanPath === "/" ? "/" : `${cleanPath}/`;
      if (
        !routes.has(cleanPath) &&
        !routes.has(withSlash) &&
        !routes.has(target.split("?")[0].split("#")[0])
      ) {
        if (isNonCritical) {
          mediaWarnings.push({
            target,
            source: path.relative(ROOT_DIR, file),
            reason: isOptionalPagefind
              ? "Pagefind bundle not built yet (run build:pagefind)"
              : isPendingArchive
                ? "Archive month not generated yet"
                : "Media asset not yet imported",
          });
        } else {
          criticalBroken.push({
            target,
            source: path.relative(ROOT_DIR, file),
            reason: "Route not found",
          });
        }
      }
    }
  }

  return {
    ok: criticalBroken.length === 0,
    criticalBroken,
    mediaWarnings,
    scannedCount: scannedFiles.length,
  };
}

/**
 * 2. Check Orphans: Identify concept documents never linked anywhere.
 * In OKF, all concepts cataloged in index.md or sitemap.xml are part of the knowledge corpus.
 */
export function checkOrphans() {
  const referencedTargets = new Set();
  const allConceptFiles = [];

  const dirs = contentDirs();
  for (const d of dirs) {
    const dirPath = path.join(ROOT_DIR, d);
    if (!fs.existsSync(dirPath)) continue;
    for (const f of fs.readdirSync(dirPath)) {
      if (f.endsWith(".md") || f.endsWith(".mdx")) {
        allConceptFiles.push(`${d}/${f}`);
      }
    }
  }

  // Scan files that contain navigational and progressive index links
  const referrerFiles = [
    path.join(ROOT_DIR, "index.html"),
    path.join(ROOT_DIR, "index.md"),
    path.join(ROOT_DIR, "sitemap.xml"),
    path.join(ROOT_DIR, "templates/menu.mdx"),
    path.join(ROOT_DIR, "templates/sidebar.mdx"),
    path.join(ROOT_DIR, "pages/home.md"),
    path.join(ROOT_DIR, "pages/prose.md"),
    path.join(ROOT_DIR, "samples/pages/home.md"),
    path.join(ROOT_DIR, "samples/pages/prose.md"),
  ];

  for (const file of referrerFiles) {
    if (!fs.existsSync(file)) continue;
    const content = fs.readFileSync(file, "utf8");
    const links = extractLinks(file, content);
    for (const l of links) {
      referencedTargets.add(
        l.raw
          .trim()
          .replace(/^\//, "")
          .replace(/\.(md|mdx)$/, ""),
      );
      referencedTargets.add(l.raw.trim());
    }
  }

  const orphans = [];
  for (const rel of allConceptFiles) {
    const source = fs.readFileSync(path.join(ROOT_DIR, rel), "utf8");
    if (/^---\r?\n[\s\S]*?^draft:\s*true\s*$/m.test(source)) continue;
    const publicRel = rel.replace(/^samples\//, "");
    const base = publicRel.replace(/\.(md|mdx)$/, "");
    const plainName = path.basename(base);

    const isReferenced =
      referencedTargets.has(rel) ||
      referencedTargets.has(`/${rel}`) ||
      referencedTargets.has(publicRel) ||
      referencedTargets.has(`/${publicRel}`) ||
      referencedTargets.has(base) ||
      referencedTargets.has(`/${base}`) ||
      referencedTargets.has(plainName) ||
      referencedTargets.has(`/${plainName}`);

    if (!isReferenced) {
      orphans.push(rel);
    }
  }

  return { ok: orphans.length === 0, orphans, totalConcepts: allConceptFiles.length };
}

/**
 * 3. Check Dead Code: Identify unused templates or dead internal exports.
 */
export function checkDeadCode() {
  const deadItems = [];
  const templatesDir = path.join(ROOT_DIR, "templates");

  if (fs.existsSync(templatesDir)) {
    const templateFiles = fs
      .readdirSync(templatesDir)
      .filter((f) => f.endsWith(".mdx") || f.endsWith(".js"));
    const sourceFilesToSearch = [
      path.join(ROOT_DIR, "index.html"),
      ...fs.readdirSync(templatesDir).map((f) => path.join(templatesDir, f)),
      path.join(ROOT_DIR, "tests/build.test.js"),
    ];

    for (const tpl of templateFiles) {
      const baseName = tpl.replace(/\.(mdx|js)$/, "");
      let used = false;

      for (const src of sourceFilesToSearch) {
        if (!fs.existsSync(src)) continue;
        if (src.endsWith(tpl)) continue;
        const content = fs.readFileSync(src, "utf8");
        if (content.includes(tpl) || content.includes(baseName)) {
          used = true;
          break;
        }
      }

      if (!used) {
        deadItems.push({ type: "Unused Template", file: `templates/${tpl}` });
      }
    }
  }

  return { ok: deadItems.length === 0, deadItems };
}

/**
 * Run all integrity checks together.
 */
export function runAllChecks(options = { log: false }) {
  const routes = checkRoutes();
  const orphans = checkOrphans();
  const deadCode = checkDeadCode();

  const allOk = routes.ok && orphans.ok && deadCode.ok;

  if (options.log) {
    if (allOk) {
      console.log(`✓ [Integrity Check] 0 critical broken routes, 0 orphans, 0 dead code issues.`);
      if (routes.mediaWarnings.length > 0) {
        console.log(
          `ℹ️ [Notice] ${routes.mediaWarnings.length} media reference(s) (tweets_media/images) pending local asset import.`,
        );
      }
    } else {
      if (!routes.ok) {
        console.warn(
          `⚠️ [Routes Warning] ${routes.criticalBroken.length} critical broken route(s):`,
          routes.criticalBroken,
        );
      }
      if (!orphans.ok) {
        console.warn(
          `⚠️ [Orphans Warning] ${orphans.orphans.length} unreferenced concept(s):`,
          orphans.orphans,
        );
      }
      if (!deadCode.ok) {
        console.warn(
          `⚠️ [Dead Code Warning] ${deadCode.deadItems.length} unused item(s):`,
          deadCode.deadItems,
        );
      }
    }
  }

  return { ok: allOk, routes, orphans, deadCode };
}

if (process.argv[1] && process.argv[1].endsWith("checker.js")) {
  const result = runAllChecks({ log: true });
  if (!result.ok) process.exit(1);
}
