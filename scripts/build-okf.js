import fs from "node:fs";
import path from "node:path";
import { runAllChecks } from "./checker.js";
import { writeFileIfChanged } from "./fs-util.js";
import { escapeHtml, escapeXml, safeUrl } from "./html-safe.js";
import { renderContent } from "./markdown.js";
import { appendAndMaybeTrim, appendKablamo, MAX_LOG_EVENTS } from "./okf-log.js";
import {
  contentDirs,
  isDemoProfile,
  pagesDir,
  prefixHtmlUrls,
  publicOutDir,
  publicUrl,
  withBase,
  yearArchiveDir,
} from "./site-config.js";

const ROOT_DIR = path.resolve(".");
const CONCEPT_DIRS = contentDirs();
const DEMO = isDemoProfile();

/**
 * Parse simple YAML frontmatter without external dependencies.
 */
function parseFrontmatter(content) {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return { data: {}, body: content };

  const yamlBlock = match[1];
  const body = content.slice(match[0].length).trim();
  const data = {};

  for (const line of yamlBlock.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const colonIdx = trimmed.indexOf(":");
    if (colonIdx === -1) continue;

    const key = trimmed.slice(0, colonIdx).trim();
    let val = trimmed.slice(colonIdx + 1).trim();

    // Remove quotes
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    // Handle booleans
    else if (val === "true") {
      val = true;
    } else if (val === "false") {
      val = false;
    }
    // Handle inline lists: [a, b]
    else if (val.startsWith("[") && val.endsWith("]")) {
      val = val
        .slice(1, -1)
        .split(",")
        .map((s) => s.trim().replace(/^['"]|['"]$/g, ""))
        .filter(Boolean);
    }

    data[key] = val;
  }

  return { data, body };
}

/**
 * Scan concept directories for OKF 0.2 concept files.
 */
function collectConcepts() {
  const concepts = [];

  for (const dir of CONCEPT_DIRS) {
    const dirPath = path.join(ROOT_DIR, dir);
    if (!fs.existsSync(dirPath)) continue;

    const files = fs.readdirSync(dirPath);
    for (const file of files) {
      if (!file.endsWith(".md") && !file.endsWith(".mdx")) continue;
      if (file === "index.md" || file === "log.md") continue;

      const filePath = path.join(dirPath, file);
      const content = fs.readFileSync(filePath, "utf8");
      const { data, body } = parseFrontmatter(content);

      if (!data.type) {
        const inferredType = data.category
          ? data.category.charAt(0).toUpperCase() + data.category.slice(1)
          : dir.endsWith("prose")
            ? "Prose"
            : "Page";

        console.warn(`ℹ️ [OKF 0.2] Inferred missing 'type: ${inferredType}' for ${dir}/${file}`);
        data.type = inferredType;

        if (!DEMO) {
          const updatedContent = content.replace(/^---\r?\n/, `---\ntype: ${inferredType}\n`);
          fs.writeFileSync(filePath, updatedContent, "utf8");
        }
      }

      const publicDirName = dir.replace(/^samples\//, "");
      concepts.push({
        id: `${publicDirName}/${file.replace(/\.(md|mdx)$/, "")}`,
        relPath: `${publicDirName}/${file}`,
        title: data.title || file.replace(/\.(md|mdx)$/, ""),
        type: data.type,
        category: data.category || "",
        description: data.description || "",
        date: data.date || "",
        draft: Boolean(data.draft),
        ishidden: data.ishidden,
        hidden: data.hidden,
        tags: Array.isArray(data.tags) ? data.tags : [],
        fullPath: filePath,
        body,
      });
    }
  }

  return concepts;
}

/**
 * Generate or update progressive disclosure index.md.
 */
function updateProgressiveIndex(concepts) {
  const indexPath = path.join(ROOT_DIR, "index.md");
  const now = new Date().toISOString();

  let md = `# Knowledge Index\n\n`;
  md += `> Progressive disclosure index conforming to the [Open Knowledge Format 0.2](https://github.com/GoogleCloudPlatform/open-knowledge-format).\n`;
  md += `> Last updated at build: \`${now}\`\n\n`;
  md += `## Concepts (${concepts.length})\n\n`;
  md += `| Concept | Type | Description | Link |\n`;
  md += `| :--- | :--- | :--- | :--- |\n`;

  for (const c of concepts) {
    const cleanDesc = String(c.description || "").replace(/\|/g, "\\|");
    const cleanTitle = String(c.title || "").replace(/\|/g, "\\|");
    md += `| **${cleanTitle}** | \`${c.type}\` | ${cleanDesc || "—"} | [${c.id}](${withBase(`/${c.relPath}`)}) |\n`;
  }

  md += `\n---\n*Generated at build-time by OKF 0.2 pipeline.*\n`;
  writeFileIfChanged(indexPath, md);
}

/**
 * Ensure log.md exists with header + table chrome.
 */
function ensureLogSkeleton(timestamp) {
  const logPath = path.join(ROOT_DIR, "log.md");
  if (fs.existsSync(logPath)) return;
  let initialLog = `# Update Log\n\n`;
  initialLog += `Chronological history of updates conforming to [Open Knowledge Format 0.2](https://github.com/GoogleCloudPlatform/open-knowledge-format).\n\n`;
  initialLog += `Keeps the last ${MAX_LOG_EVENTS} events unless a \`kablamo\` hold is open (cleared by the next successful full build).\n\n`;
  initialLog += `| Timestamp | Actor | Action | Target | Description |\n`;
  initialLog += `| :--- | :--- | :--- | :--- | :--- |\n`;
  initialLog += `| ${timestamp} | human:locus | init | locus | Initialized repository with Skeleton and OKF 0.2 |\n`;
  fs.writeFileSync(logPath, initialLog, "utf8");
}

/**
 * Append a successful full-build row; clear any open kablamo; trim to last N events.
 */
function updateLog(concepts) {
  const logPath = path.join(ROOT_DIR, "log.md");
  const timestamp = new Date().toISOString();
  const actor = "process:build-okf/0.2";
  ensureLogSkeleton(timestamp);

  let existing = fs.readFileSync(logPath, "utf8");
  const holdNote = `Keeps the last ${MAX_LOG_EVENTS} events unless a \`kablamo\` hold is open (cleared by the next successful full build).`;
  if (!existing.includes("kablamo")) {
    existing = existing.replace(
      /(Chronological history of updates conforming to \[Open Knowledge Format 0\.2\]\([^)]+\)\.)\n\n/,
      `$1\n\n${holdNote}\n\n`,
    );
  }
  const result = appendAndMaybeTrim(
    existing,
    {
      timestamp,
      actor,
      action: "build",
      target: "bundle",
      description: `Validated ${concepts.length} OKF concepts and updated index`,
    },
    { max: MAX_LOG_EVENTS, clearKablamo: true },
  );
  fs.writeFileSync(logPath, result.content, "utf8");
  if (result.cleared) {
    console.log("🩹 [OKF log] Cleared open kablamo hold.");
  }
  if (result.held) {
    console.log("🛑 [OKF log] Kablamo hold active — skipping trim.");
  } else if (result.trimmed) {
    console.log(`✂️ [OKF log] Trimmed to last ${MAX_LOG_EVENTS} events.`);
  }
}

/**
 * Record integrity/build catastrophe; suspend log trim until a later clear.
 */
function recordKablamo(description) {
  const logPath = path.join(ROOT_DIR, "log.md");
  const timestamp = new Date().toISOString();
  const actor = "process:build-okf/0.2";
  ensureLogSkeleton(timestamp);
  const existing = fs.readFileSync(logPath, "utf8");
  const result = appendKablamo(existing, {
    timestamp,
    actor,
    description,
  });
  fs.writeFileSync(logPath, result.content, "utf8");
  console.warn("💥 [OKF log] Kablamo recorded — log trim suspended until cleared.");
}

/**
 * Generate valid sitemap.xml.
 */
function generateSitemap(concepts) {
  const sitemapPath = path.join(ROOT_DIR, "sitemap.xml");
  const now = new Date().toISOString().split("T")[0];

  let xml = `<?xml version="1.0" encoding="UTF-8"?>\n`;
  xml += `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n`;
  xml += `  <url>\n    <loc>${publicUrl("/")}</loc>\n    <lastmod>${now}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>1.0</priority>\n  </url>\n`;

  for (const c of concepts) {
    const loc = publicUrl(`/${c.relPath.replace(/\.(md|mdx)$/, "")}`);
    xml += `  <url>\n    <loc>${escapeXml(loc)}</loc>\n    <lastmod>${now}</lastmod>\n    <changefreq>monthly</changefreq>\n    <priority>0.8</priority>\n  </url>\n`;
  }

  xml += `</urlset>\n`;
  if (!DEMO) writeFileIfChanged(sitemapPath, xml);
  writeFileIfChanged(path.join(publicOutDir(ROOT_DIR), "sitemap.xml"), xml);
}

function generateMonthlyArchives(concepts) {
  const archiveDir = yearArchiveDir(ROOT_DIR);
  if (fs.existsSync(archiveDir)) {
    for (const file of fs.readdirSync(archiveDir)) {
      if (file.endsWith(".md") || file.endsWith(".mdx")) {
        fs.rmSync(path.join(archiveDir, file), { force: true });
      }
    }
  } else {
    fs.mkdirSync(archiveDir, { recursive: true });
  }

  const prosePosts = concepts
    .filter((c) => c.relPath.startsWith("prose/"))
    .sort((a, b) => new Date(a.date || 0) - new Date(b.date || 0));

  const archives = {};

  for (const post of prosePosts) {
    if (!post.date) continue;
    const date = new Date(post.date);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const key = `${year}-${month}`;

    if (!archives[key]) archives[key] = [];
    archives[key].push(post);
  }

  for (const [key, posts] of Object.entries(archives)) {
    const [year, month] = key.split("-");
    const monthNames = [
      "January",
      "February",
      "March",
      "April",
      "May",
      "June",
      "July",
      "August",
      "September",
      "October",
      "November",
      "December",
    ];
    const monthName = monthNames[parseInt(month) - 1];

    const filePath = path.join(archiveDir, `${key}.md`);
    let content = `---\ntitle: ${monthName} ${year}\ntype: Page\nishidden: true\n---\n\n# ${monthName} ${year}\n\n`;

    if (posts.length > 0) {
      content += `<ul>\n`;
      for (const p of posts) {
        const href = escapeHtml(withBase(`/${p.relPath.replace(/\.(md|mdx)$/, "")}`));
        const title = escapeHtml(p.title);
        const desc = escapeHtml(p.description || "No description available.");
        content += `  <li><a href="${href}"><strong>${title}</strong></a> - ${desc}</li>\n`;
      }
      content += `</ul>\n`;
    } else {
      content += `${monthName}\n`;
    }

    writeFileIfChanged(filePath, content);
  }
}
function generateRss(concepts) {
  const rssPath = path.join(ROOT_DIR, "rss.xml");
  const now = new Date().toUTCString();
  const channelLink = publicUrl("/");

  let xml = `<?xml version="1.0" encoding="UTF-8"?>\n`;
  xml += `<rss version="2.0">\n`;
  xml += `  <channel>\n`;
  xml += `    <title>Locus</title>\n`;
  xml += `    <link>${channelLink}</link>\n`;
  xml += `    <description>${DEMO ? "Fictional Locus sample." : "Personal website for a lousy AI engineer who sometimes has good ideas."}</description>\n`;
  xml += `    <lastBuildDate>${now}</lastBuildDate>\n`;

  for (const c of concepts) {
    const link = publicUrl(`/${c.relPath.replace(/\.(md|mdx)$/, "")}`);
    xml += `    <item>\n`;
    xml += `      <title>${escapeXml(c.title)}</title>\n`;
    xml += `      <link>${escapeXml(link)}</link>\n`;
    xml += `      <description>${escapeXml(c.description || c.title)}</description>\n`;
    xml += `      <pubDate>${now}</pubDate>\n`;
    xml += `      <guid>${escapeXml(publicUrl(`/${c.relPath}`))}</guid>\n`;
    xml += `    </item>\n`;
  }

  xml += `  </channel>\n`;
  xml += `</rss>\n`;
  if (!DEMO) writeFileIfChanged(rssPath, xml);
  writeFileIfChanged(path.join(publicOutDir(ROOT_DIR), "rss.xml"), xml);
}

/**
 * Generate public/home.json, public/pages.json, and public/posts.json,
 * and sync pre-rendered content into index.html.
 */
function updateDynamicHomeAndPosts(concepts) {
  const publicDir = publicOutDir(ROOT_DIR);
  if (!fs.existsSync(publicDir)) fs.mkdirSync(publicDir, { recursive: true });

  // 1. Process home.md
  const homePath = path.join(ROOT_DIR, pagesDir(), "home.md");
  let homeData = {
    title: "Locus",
    description: "Personal website for a lousy AI engineer who sometimes has good ideas.",
    date: new Date().toISOString().split("T")[0],
    bodyHtml: "<p>Welcome to Locus.</p>",
  };

  if (fs.existsSync(homePath)) {
    const homeContent = fs.readFileSync(homePath, "utf8");
    const { data, body } = parseFrontmatter(homeContent);
    if (!data.draft) {
      homeData = {
        title: data.title || "Locus",
        description: data.description || "",
        date: data.date || "",
        bodyHtml: prefixHtmlUrls(renderContent(body, `${pagesDir()}/home.md`)),
        url: withBase("/"),
      };
    }
  }

  writeFileIfChanged(path.join(publicDir, "home.json"), JSON.stringify(homeData, null, 2) + "\n");

  // 2. Process all Pages:
  // YAML: ishidden set (any value) or hidden: true keeps a page out of the header nav.
  // All other pages appear in the header as Home • Page • Page links.
  const allPages = concepts
    .filter((c) => c.relPath.startsWith("pages/"))
    .map((c) => {
      const inNav = c.ishidden === undefined && c.hidden !== true;
      const slug = path.basename(c.relPath).replace(/\.(md|mdx)$/, "");
      return {
        id: c.id,
        slug,
        title: c.title,
        description: c.description,
        date: c.date,
        type: c.type,
        url: withBase(slug === "home" ? "/" : `/${slug}`),
        inNav,
        // Keep legacy key so older clients still filter correctly
        inSidebar: inNav,
        bodyHtml: prefixHtmlUrls(renderContent(c.body, c.relPath)),
      };
    });

  // Monthly year index pages (pages/year/YYYY-MM.md) — not top-level concepts
  const yearDir = yearArchiveDir(ROOT_DIR);
  if (fs.existsSync(yearDir)) {
    for (const file of fs.readdirSync(yearDir)) {
      if (!file.endsWith(".md") && !file.endsWith(".mdx")) continue;
      const baseName = file.replace(/\.(md|mdx)$/, "");
      const filePath = path.join(yearDir, file);
      const content = fs.readFileSync(filePath, "utf8");
      const { data, body } = parseFrontmatter(content);
      if (data.draft) continue;
      allPages.push({
        id: `pages/year/${baseName}`,
        slug: `year/${baseName}`,
        title: data.title || baseName,
        description: data.description || "",
        date: data.date || "",
        type: data.type || "Page",
        url: withBase(`/year/${baseName}`),
        inNav: false,
        inSidebar: false,
        bodyHtml: prefixHtmlUrls(renderContent(body, file)),
      });
    }
  }

  writeFileIfChanged(path.join(publicDir, "pages.json"), JSON.stringify(allPages, null, 2) + "\n");

  // 3. Process all Prose posts (with "tags and stuff")
  const allTags = new Set();
  const prosePosts = concepts
    .filter((c) => c.relPath.startsWith("prose/"))
    .sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0))
    .map((c) => {
      const tags = Array.isArray(c.tags) ? c.tags : [];
      for (const t of tags) allTags.add(t);
      return {
        id: c.id,
        title: c.title,
        description: c.description,
        date: c.date,
        type: c.type,
        category: c.category,
        tags,
        url: withBase(`/${c.relPath.replace(/\.(md|mdx)$/, "")}`),
        bodyHtml: prefixHtmlUrls(renderContent(c.body, c.relPath)),
      };
    });

  writeFileIfChanged(
    path.join(publicDir, "posts.json"),
    JSON.stringify(prosePosts, null, 2) + "\n",
  );

  // 4. Inject updated markup into index.html
  const indexHtmlPath = path.join(ROOT_DIR, "index.html");
  if (fs.existsSync(indexHtmlPath)) {
    let indexHtml = fs.readFileSync(indexHtmlPath, "utf8");

    // Header nav: Home + pages (horizontal • separators, not the sidebar list)
    const navPages = allPages.filter((p) => p.inNav && p.slug !== "home");
    const headerNavParts = [`<a href="${escapeHtml(withBase("/"))}">Home</a>`];
    for (const p of navPages) {
      headerNavParts.push(`<a href="${escapeHtml(safeUrl(p.url))}">${escapeHtml(p.title)}</a>`);
    }
    const headerNavHtml = headerNavParts.join(" &bull; ");

    // Sidebar: Recent Posts (top 5)
    let sidebarPostsHtml = "";
    for (const post of prosePosts.slice(0, 5)) {
      sidebarPostsHtml += `<li style="margin-bottom: 0.75rem;"><a href="${escapeHtml(safeUrl(post.url))}">${escapeHtml(post.title)}</a></li>`;
    }

    // Sidebar: Tags chips
    let sidebarTagsHtml = "";
    for (const tag of Array.from(allTags).slice(0, 12)) {
      sidebarTagsHtml += `<a href="${escapeHtml(withBase(`/?tag=${encodeURIComponent(tag)}`))}" style="display: inline-block; padding: 2px 8px; font-size: 1.1rem; border-radius: 4px; border: 1px solid var(--border); color: var(--text); text-decoration: none; margin: 0 4px 4px 0;">#${escapeHtml(tag)}</a>`;
    }

    // Main section: Top 8 recent posts cards (with tags and stuff)
    let postsCardsHtml = '<div class="recent-posts-grid">';
    for (const post of prosePosts.slice(0, 8)) {
      const dateStr = post.date
        ? new Date(post.date).toLocaleDateString("en-US", {
            year: "numeric",
            month: "short",
            day: "numeric",
          })
        : "";
      const tagsBadges = post.tags
        .map(
          (t) =>
            `<a href="${escapeHtml(withBase(`/?tag=${encodeURIComponent(t)}`))}" style="font-size: 1.1rem; color: var(--accent); margin-right: 6px; text-decoration: none;">#${escapeHtml(t)}</a>`,
        )
        .join("");
      const category = escapeHtml(post.category || post.type || "Post");
      postsCardsHtml += `
        <article class="post-card" style="margin-bottom: 2rem; padding-bottom: 1.5rem; border-bottom: 1px solid var(--border);">
          <div style="font-size: 1.2rem; color: var(--text-muted); margin-bottom: 0.3rem;">
            ${dateStr ? `<time>${escapeHtml(dateStr)}</time> &bull; ` : ""}<span style="text-transform: uppercase; letter-spacing: 0.05em; font-size: 1.1rem; color: var(--accent);">${category}</span>
          </div>
          <h4 style="margin: 0 0 0.5rem 0; font-size: 2rem;">
            <a href="${escapeHtml(safeUrl(post.url))}" style="text-decoration: none; color: var(--text);">${escapeHtml(post.title)}</a>
          </h4>
          ${post.description ? `<p style="margin: 0 0 0.5rem 0; color: var(--text-muted); font-size: 1.4rem;">${escapeHtml(post.description)}</p>` : ""}
          ${tagsBadges ? `<div style="margin-top: 0.4rem;">${tagsBadges}</div>` : ""}
        </article>`;
    }
    postsCardsHtml += "</div>";

    // Replace dynamic slots using regex markers
    if (indexHtml.includes("<!-- HEADER_NAV_START -->")) {
      indexHtml = indexHtml.replace(
        /<!-- HEADER_NAV_START -->[\s\S]*?<!-- HEADER_NAV_END -->/,
        `<!-- HEADER_NAV_START -->\n${headerNavHtml}\n<!-- HEADER_NAV_END -->`,
      );
    }
    if (indexHtml.includes("<!-- SIDEBAR_POSTS_START -->")) {
      indexHtml = indexHtml.replace(
        /<!-- SIDEBAR_POSTS_START -->[\s\S]*?<!-- SIDEBAR_POSTS_END -->/,
        `<!-- SIDEBAR_POSTS_START -->\n${sidebarPostsHtml}\n<!-- SIDEBAR_POSTS_END -->`,
      );
    }
    if (indexHtml.includes("<!-- SIDEBAR_TAGS_START -->")) {
      indexHtml = indexHtml.replace(
        /<!-- SIDEBAR_TAGS_START -->[\s\S]*?<!-- SIDEBAR_TAGS_END -->/,
        `<!-- SIDEBAR_TAGS_START -->\n${sidebarTagsHtml}\n<!-- SIDEBAR_TAGS_END -->`,
      );
    }
    if (indexHtml.includes("<!-- HOME_CONTENT_START -->")) {
      indexHtml = indexHtml.replace(
        /<!-- HOME_CONTENT_START -->[\s\S]*?<!-- HOME_CONTENT_END -->/,
        `<!-- HOME_CONTENT_START -->\n${homeData.bodyHtml}\n<!-- HOME_CONTENT_END -->`,
      );
    }
    if (indexHtml.includes("<!-- RECENT_POSTS_START -->")) {
      indexHtml = indexHtml.replace(
        /<!-- RECENT_POSTS_START -->[\s\S]*?<!-- RECENT_POSTS_END -->/,
        `<!-- RECENT_POSTS_START -->\n${postsCardsHtml}\n<!-- RECENT_POSTS_END -->`,
      );
    }

    writeFileIfChanged(indexHtmlPath, indexHtml);
  }
}

/**
 * Parse --mode=full|targeted from argv. Defaults to full.
 */
function parseMode(argv) {
  const flag = argv.find((a) => a.startsWith("--mode="));
  if (!flag) return "full";
  const mode = flag.slice("--mode=".length);
  if (mode !== "full" && mode !== "targeted") {
    throw new Error(`Invalid --mode=${mode}; use full or targeted`);
  }
  return mode;
}

/**
 * Main build-time execution.
 * @param {"full" | "targeted"} mode
 */
const RASTER_IMAGE = /\.(jpe?g|png|webp|gif)$/i;
const MAX_MEDIA_BYTES = 2097152;

function assertMediaFolder(dir) {
  if (!fs.existsSync(dir)) return;
  for (const name of fs.readdirSync(dir)) {
    const filePath = path.join(dir, name);
    const stat = fs.statSync(filePath);
    if (stat.isDirectory()) {
      assertMediaFolder(filePath);
      continue;
    }
    if (!RASTER_IMAGE.test(name) || stat.size > MAX_MEDIA_BYTES) {
      throw new Error(
        `Media file is not a size-capped raster image: ${path.relative(ROOT_DIR, filePath)}`,
      );
    }
  }
}

function main(mode = "full") {
  assertMediaFolder(path.join(ROOT_DIR, "public", "images"));
  assertMediaFolder(path.join(ROOT_DIR, "samples", "images"));
  console.log("⚡ [OKF 0.2] Scanning knowledge concepts...");
  const concepts = collectConcepts();
  const published = concepts.filter((c) => !c.draft);
  const draftCount = concepts.length - published.length;
  console.log(
    `✓ [OKF 0.2] Found ${concepts.length} concepts (${published.length} published, ${draftCount} draft)`,
  );

  if (!DEMO) {
    console.log("📝 [OKF 0.2] Updating index.md (progressive disclosure)...");
    updateProgressiveIndex(published);
  }

  console.log("📁 [Archives] Generating monthly archive pages...");
  generateMonthlyArchives(published);

  console.log("🌐 [OKF 0.2] Updating sitemap.xml & rss.xml...");
  generateSitemap(published);
  generateRss(published);

  console.log("🔄 [Dynamic Home & Posts] Syncing home.md content and recent blog posts...");
  updateDynamicHomeAndPosts(published);

  if (mode === "full" && !DEMO) {
    console.log("🔍 [Integrity] Running build-time routes, orphans & dead code check...");
    const checkResult = runAllChecks({ log: true });
    if (!checkResult.ok) {
      const bits = [];
      if (!checkResult.routes.ok)
        bits.push(`${checkResult.routes.criticalBroken.length} broken route(s)`);
      if (!checkResult.orphans.ok) bits.push(`${checkResult.orphans.orphans.length} orphan(s)`);
      if (!checkResult.deadCode.ok)
        bits.push(`${checkResult.deadCode.deadItems.length} dead item(s)`);
      recordKablamo(`Integrity check failed: ${bits.join(", ") || "unknown"}`);
      throw new Error(
        "Build failed integrity check: broken routes, orphans, or dead code detected.",
      );
    }
    console.log("📜 [OKF 0.2] Appending to log.md (audit log)...");
    updateLog(published);
  } else if (DEMO) {
    console.log("📜 [OKF demo] Skipping repo index/log updates and integrity suite.");
  } else {
    console.log("📜 [OKF targeted] Skipping log.md append.");
    console.log("🔍 [OKF targeted] Skipping integrity checks (big suite).");
  }

  console.log(
    mode === "full"
      ? "🎉 [OKF 0.2] Build-time update complete."
      : "🎉 [OKF targeted] Refresh complete.",
  );
}

const mode = parseMode(process.argv.slice(2));
main(mode);
