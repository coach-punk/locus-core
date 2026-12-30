import fs from "node:fs";
import path from "node:path";

let test, describe, assert;

if (process.env.VITEST || globalThis.__vitest_worker__) {
  const vitest = await import("vite-plus/test");
  test = vitest.test;
  describe = vitest.describe;
  assert = (await import("node:assert/strict")).default;
} else {
  const nodeTest = await import("node:test");
  test = nodeTest.test;
  describe = nodeTest.describe;
  assert = (await import("node:assert/strict")).default;
}

const ROOT_DIR = path.resolve(".");

describe("Build-Time Template & Architecture Verification", () => {
  test("all 6 core templates exist and are populated", () => {
    const requiredTemplates = [
      "templates/page.mdx",
      "templates/header.mdx",
      "templates/menu.mdx",
      "templates/sidebar.mdx",
      "templates/footer.mdx",
      "templates/prose.mdx",
    ];

    for (const relPath of requiredTemplates) {
      const fullPath = path.join(ROOT_DIR, relPath);
      assert.ok(fs.existsSync(fullPath), `Template missing: ${relPath}`);
      const content = fs.readFileSync(fullPath, "utf8");
      assert.ok(content.trim().length > 0, `Template is empty: ${relPath}`);
    }
  });

  test("Skeleton CSS is present with custom additions", () => {
    const cssPath = path.join(ROOT_DIR, "public/skeleton.css");
    assert.ok(fs.existsSync(cssPath), "public/skeleton.css must exist");
    const css = fs.readFileSync(cssPath, "utf8");

    // 1. Classic Skeleton grid classes
    assert.ok(css.includes(".container"), "Missing .container in Skeleton CSS");
    assert.ok(css.includes(".columns"), "Missing .columns in Skeleton CSS");
    assert.ok(
      css.includes(".row:after") || css.includes(".u-cf"),
      "Missing clearfixes in Skeleton CSS",
    );

    // 2. Modern additions: CSS variables & auto dark mode
    assert.ok(css.includes(":root"), "Missing :root CSS variables");
    assert.ok(css.includes("prefers-color-scheme: dark"), "Missing dark mode media query");

    // 3. Modern additions: Picture-frame Lightbox for public/lightbox.js
    assert.ok(css.includes("lightbox-dialog"), "Missing lightbox-dialog styles for lightbox.js");
    assert.ok(css.includes("lightbox-frame"), "Missing lightbox-frame styles for lightbox.js");
  });

  test("client scripts exist in public assets", () => {
    assert.ok(
      fs.existsSync(path.join(ROOT_DIR, "public/scripts/lightbox.js")),
      "public/scripts/lightbox.js must exist",
    );
    assert.ok(
      fs.existsSync(path.join(ROOT_DIR, "public/scripts/app.js")),
      "public/scripts/app.js must exist",
    );
  });

  test("html-safe helpers block XSS payloads", async () => {
    const { escapeHtml, safeUrl, sanitizeHtml } = await import("../scripts/html-safe.js");

    assert.equal(escapeHtml("<img src=x onerror=alert(1)>"), "&lt;img src=x onerror=alert(1)&gt;");
    assert.equal(safeUrl("javascript:alert(1)"), "#");
    assert.equal(safeUrl("/prose/hello"), "/prose/hello");

    const dirty =
      '<p ok></p><script>alert(1)</script><img src=x onerror=alert(1)><a href="javascript:alert(1)">x</a>';
    const clean = sanitizeHtml(dirty);
    assert.ok(!/<script/i.test(clean), "script tags must be removed");
    assert.ok(!/onerror/i.test(clean), "event handlers must be stripped");
    assert.ok(!/javascript:/i.test(clean), "javascript: URLs must be neutralized");
  });

  test("remark/rehype renders footnotes and reference-style links", async () => {
    const { markdownToHtml } = await import("../scripts/markdown.js");

    const html = markdownToHtml(`See [Markdown] and a note.[^1]

[^1]: Big note with depth.

    Second paragraph of the footnote.

[Markdown]: https://daringfireball.net/projects/markdown/
`);

    assert.ok(
      html.includes('href="https://daringfireball.net/projects/markdown/"'),
      "reference-style link must resolve",
    );
    assert.ok(/data-footnote-ref/i.test(html), "footnote callout must be rendered");
    assert.ok(/class="footnotes"|data-footnotes/i.test(html), "footnotes section must be rendered");
    assert.ok(html.includes("Big note with depth"), "footnote body must be present");
    assert.ok(!html.includes("[^1]"), "raw footnote marker must not remain");
    assert.ok(!html.includes("[Markdown]"), "unresolved reference label must not remain");
  });

  test("Open Knowledge Format (OKF 0.2) compliance", () => {
    // 1. Reserved files exist
    const indexPath = path.join(ROOT_DIR, "index.md");
    const logPath = path.join(ROOT_DIR, "log.md");
    assert.ok(fs.existsSync(indexPath), "index.md must exist for OKF 0.2 progressive disclosure");
    assert.ok(fs.existsSync(logPath), "log.md must exist for OKF 0.2 update history");

    const indexContent = fs.readFileSync(indexPath, "utf8");
    assert.ok(indexContent.includes("# Knowledge Index"), "index.md missing header");

    const logContent = fs.readFileSync(logPath, "utf8");
    assert.ok(logContent.includes("# Update Log"), "log.md missing header");

    // 2. Concept documents must carry required 'type' field
    const conceptDirs = ["pages", "prose"];
    for (const dir of conceptDirs) {
      const dirPath = path.join(ROOT_DIR, dir);
      if (!fs.existsSync(dirPath)) continue;

      const files = fs.readdirSync(dirPath);
      for (const file of files) {
        if (!file.endsWith(".md") && !file.endsWith(".mdx")) continue;
        if (file === "index.md" || file === "log.md") continue;

        const content = fs.readFileSync(path.join(dirPath, file), "utf8");
        const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
        assert.ok(match, `${dir}/${file} must contain YAML frontmatter delimited by ---`);
        const frontmatter = match[1];
        assert.ok(
          /type:\s*\S+/.test(frontmatter),
          `${dir}/${file} missing required 'type' in frontmatter`,
        );
      }
    }

    // 3. Sitemap and RSS feeds exist and have valid XML tags
    const sitemapPath = path.join(ROOT_DIR, "sitemap.xml");
    const rssPath = path.join(ROOT_DIR, "rss.xml");
    assert.ok(fs.existsSync(sitemapPath), "sitemap.xml must exist");
    assert.ok(fs.existsSync(rssPath), "rss.xml must exist");
    assert.ok(
      fs.readFileSync(sitemapPath, "utf8").includes("<urlset"),
      "sitemap.xml must contain <urlset>",
    );
    assert.ok(fs.readFileSync(rssPath, "utf8").includes("<rss"), "rss.xml must contain <rss>");
  });

  test("routes checker: all internal links and asset references resolve", async () => {
    const { checkRoutes } = await import("../scripts/checker.js");
    const result = checkRoutes();
    assert.ok(result.ok, `Broken routes found: ${JSON.stringify(result.criticalBroken)}`);
  });

  test("routes checker: missing /pagefind asset refs are non-critical", async () => {
    const { checkRoutes } = await import("../scripts/checker.js");
    const result = checkRoutes();
    const pagefindCritical = (result.criticalBroken || []).filter((b) => {
      const t = String(b.target || "");
      return t === "/pagefind" || t.startsWith("/pagefind/");
    });
    assert.equal(
      pagefindCritical.length,
      0,
      "missing pagefind refs must not fail checkRoutes().ok",
    );
  });

  test("routes checker: skips scanning public/pagefind vendor contents", async (t) => {
    const pagefindUi = path.join(ROOT_DIR, "public/pagefind/pagefind-component-ui.js");
    if (!fs.existsSync(pagefindUi)) {
      t.skip("public/pagefind/ missing — run pnpm run build:pagefind to enable this regression");
      return;
    }
    const { checkRoutes } = await import("../scripts/checker.js");
    const result = checkRoutes();
    assert.ok(
      result.ok,
      `Pagefind vendor scan must not invent broken routes: ${JSON.stringify(result.criticalBroken?.slice?.(0, 5) ?? result.criticalBroken)}`,
    );
    const brokenFromPagefind = (result.criticalBroken || []).filter((b) =>
      String(b.source || "").includes("public/pagefind"),
    );
    assert.equal(brokenFromPagefind.length, 0, "no findings should cite public/pagefind sources");
  });

  test("orphans checker: all pages and prose concepts are discoverable and linked", async () => {
    const { checkOrphans } = await import("../scripts/checker.js");
    const result = checkOrphans();
    assert.ok(result.ok, `Orphaned concept files found: ${JSON.stringify(result.orphans)}`);
  });

  test("dead code checker: all templates and imports resolve without dead references", async () => {
    const { checkDeadCode } = await import("../scripts/checker.js");
    const result = checkDeadCode();
    assert.ok(result.ok, `Dead code issues found: ${JSON.stringify(result.deadItems)}`);
  });

  test("dynamic index: tracks home.md content and recent blog posts", () => {
    const indexPath = path.join(ROOT_DIR, "index.html");
    const indexContent = fs.readFileSync(indexPath, "utf8");

    // Asserts home.md content is rendered
    assert.ok(
      indexContent.includes('id="home-content"'),
      "index.html missing #home-content container",
    );
    assert.ok(
      indexContent.includes("Sample writing desk"),
      "index.html missing sample home content",
    );

    // Asserts recent posts section is rendered
    assert.ok(
      indexContent.includes('id="recent-posts-list"'),
      "index.html missing #recent-posts-list",
    );
    assert.ok(indexContent.includes("post-card"), "index.html missing post cards");

    // Asserts endpoints exist
    assert.ok(
      fs.existsSync(path.join(ROOT_DIR, "public/home.json")),
      "public/home.json must exist",
    );
    assert.ok(
      fs.existsSync(path.join(ROOT_DIR, "public/posts.json")),
      "public/posts.json must exist",
    );
  });

  test("AGENTS.md policy conformance", () => {
    const directoriesToCheck = ["templates", "pages", "prose", "public"];

    for (const dir of directoriesToCheck) {
      const dirPath = path.join(ROOT_DIR, dir);
      if (!fs.existsSync(dirPath)) continue;

      const entries = fs.readdirSync(dirPath, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isFile()) continue;
        const filePath = path.join(dirPath, entry.name);
        const stats = fs.statSync(filePath);

        // Check file size under 1MB
        assert.ok(stats.size < 1024 * 1024, `File ${entry.name} exceeds 1MB limit`);

        // Check line count under 800 lines for text files
        if (/\.(md|mdx|html|css|js|json|xml|txt)$/.test(entry.name)) {
          const content = fs.readFileSync(filePath, "utf8");
          const lines = content.split("\n");
          assert.ok(
            lines.length <= 800,
            `File ${entry.name} exceeds 800 lines (${lines.length} lines)`,
          );
          assert.ok(content.endsWith("\n"), `File ${entry.name} must end with a newline`);
        }
      }
    }
  });
});

describe("classifyPath", () => {
  test("classifies chrome, content, generated, ignored", async () => {
    const { classifyPath } = await import("../scripts/path-class.js");
    const root = ROOT_DIR;
    assert.equal(classifyPath(path.join(root, "templates/menu.mdx"), root), "chrome");
    assert.equal(classifyPath(path.join(root, "public/skeleton.css"), root), "chrome");
    assert.equal(classifyPath(path.join(root, "public/scripts/app.js"), root), "chrome");
    assert.equal(classifyPath(path.join(root, "samples/pages/about.md"), root), "content");
    assert.equal(
      classifyPath(path.join(root, "samples/prose/2026-12-01-paper-kites.md"), root),
      "content",
    );
    assert.equal(classifyPath(path.join(root, "pages/year/2026-04.md"), root), "generated");
    assert.equal(classifyPath(path.join(root, ".llm-wiki/index.md"), root), "ignored");
    assert.equal(classifyPath(path.join(root, "content/scratch.md"), root), "ignored");
    assert.equal(
      classifyPath(path.join(root, "public/pagefind/pagefind-component-ui.js"), root),
      "ignored",
    );
    assert.equal(classifyPath(path.join(root, "index.html"), root), "other");
  });
});

describe("writeFileIfChanged", () => {
  test("writes when file is missing or content differs; skips identical bytes", async () => {
    const { writeFileIfChanged } = await import("../scripts/fs-util.js");
    const tmpDir = path.join(ROOT_DIR, ".cache-test-fs-util");
    fs.mkdirSync(tmpDir, { recursive: true });
    const file = path.join(tmpDir, "sample.txt");
    try {
      if (fs.existsSync(file)) fs.unlinkSync(file);
      assert.equal(writeFileIfChanged(file, "hello\n"), true);
      assert.equal(fs.readFileSync(file, "utf8"), "hello\n");
      const mtime1 = fs.statSync(file).mtimeMs;
      assert.equal(writeFileIfChanged(file, "hello\n"), false);
      assert.equal(fs.statSync(file).mtimeMs, mtime1);
      assert.equal(writeFileIfChanged(file, "hello world\n"), true);
      assert.equal(fs.readFileSync(file, "utf8"), "hello world\n");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("okf-log trim + kablamo hold", () => {
  test("trims to last N events unless open kablamo; clear resumes trim", async () => {
    const { appendAndMaybeTrim, appendKablamo, hasOpenKablamo, splitLog, MAX_LOG_EVENTS } =
      await import("../scripts/okf-log.js");

    let content = `# Update Log\n\n| Timestamp | Actor | Action | Target | Description |\n| :--- | :--- | :--- | :--- | :--- |\n`;
    for (let i = 0; i < 105; i++) {
      content += `| 2026-10-18T00:00:00.${String(i).padStart(3, "0")}Z | process:test | build | bundle | event ${i} |\n`;
    }

    const trimmed = appendAndMaybeTrim(
      content,
      {
        timestamp: "2026-10-18T01:00:00.000Z",
        actor: "process:test",
        action: "build",
        target: "bundle",
        description: "newest",
      },
      { max: MAX_LOG_EVENTS, clearKablamo: true },
    );
    assert.equal(trimmed.held, false);
    assert.equal(trimmed.trimmed, true);
    assert.equal(splitLog(trimmed.content).events.length, MAX_LOG_EVENTS);
    assert.ok(trimmed.content.includes("newest"));

    const boom = appendKablamo(trimmed.content, {
      timestamp: "2026-10-18T02:00:00.000Z",
      actor: "process:test",
      description: "Integrity check failed: 1 orphan(s)",
    });
    assert.equal(boom.held, true);
    assert.equal(hasOpenKablamo(splitLog(boom.content).events), true);

    // Pad past max while held — must not trim away forensic history
    let held = boom.content;
    for (let i = 0; i < 10; i++) {
      held = appendAndMaybeTrim(
        held,
        {
          timestamp: `2026-10-18T03:00:00.${String(i).padStart(3, "0")}Z`,
          actor: "process:test",
          action: "build",
          target: "bundle",
          description: `after-kablamo ${i}`,
        },
        { max: MAX_LOG_EVENTS, clearKablamo: false },
      ).content;
    }
    assert.ok(splitLog(held).events.length > MAX_LOG_EVENTS);
    assert.ok(held.includes("kablamo"));

    const cleared = appendAndMaybeTrim(
      held,
      {
        timestamp: "2026-10-18T04:00:00.000Z",
        actor: "process:test",
        action: "build",
        target: "bundle",
        description: "recovered",
      },
      { max: MAX_LOG_EVENTS, clearKablamo: true },
    );
    assert.equal(cleared.cleared, true);
    assert.equal(cleared.held, false);
    assert.equal(splitLog(cleared.content).events.length, MAX_LOG_EVENTS);
    assert.ok(cleared.content.includes("clear"));
    assert.ok(cleared.content.includes("recovered"));
  });
});

describe("pagefind corpus", () => {
  test("excludes /error; includes home, pages, and posts", async () => {
    const { isSearchablePage, collectSearchRecords, renderCorpusHtml, urlToCorpusPath } =
      await import("../scripts/pagefind-corpus.js");

    assert.equal(isSearchablePage({ slug: "error", url: "/error" }), false);
    assert.equal(isSearchablePage({ slug: "about", url: "/about" }), true);
    assert.equal(isSearchablePage({ slug: "privacy", url: "/privacy" }), true);

    const records = collectSearchRecords({
      home: {
        title: "Locus",
        description: "Home",
        bodyHtml: "<p>Welcome home body</p>",
        url: "/",
      },
      pages: [
        {
          slug: "about",
          title: "About Me",
          url: "/about",
          bodyHtml: "<p>About body</p>",
        },
        {
          slug: "error",
          title: "Error",
          url: "/error",
          bodyHtml: "<p>hidden error notes</p>",
        },
      ],
      posts: [
        {
          title: "Paper kites at dusk",
          url: "/prose/2026-12-01-paper-kites",
          bodyHtml: "<p>Sample body</p>",
        },
      ],
    });

    const urls = records.map((r) => r.url).sort();
    assert.deepEqual(urls, ["/", "/about", "/prose/2026-12-01-paper-kites"]);
    assert.ok(!urls.includes("/error"));

    const html = renderCorpusHtml(records[0]);
    assert.ok(html.includes("<!doctype html>") || html.includes("<!DOCTYPE html>"));
    assert.ok(html.includes("data-pagefind-body"));
    assert.ok(html.includes(records[0].title));

    assert.equal(urlToCorpusPath("/", "/tmp/corpus"), path.join("/tmp/corpus", "index.html"));
    assert.equal(
      urlToCorpusPath("/about", "/tmp/corpus"),
      path.join("/tmp/corpus", "about", "index.html"),
    );
    assert.equal(
      urlToCorpusPath("/prose/foo", "/tmp/corpus"),
      path.join("/tmp/corpus", "prose", "foo", "index.html"),
    );
  });
});

describe("Pagefind build wiring", () => {
  test("build-pagefind script and package scripts exist", () => {
    assert.ok(
      fs.existsSync(path.join(ROOT_DIR, "scripts/build-pagefind.js")),
      "scripts/build-pagefind.js must exist",
    );
    assert.ok(
      fs.existsSync(path.join(ROOT_DIR, "scripts/pagefind-corpus.js")),
      "scripts/pagefind-corpus.js must exist",
    );
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, "package.json"), "utf8"));
    assert.ok(
      String(pkg.scripts.build).includes("build-pagefind"),
      "build script must run pagefind indexing",
    );
    assert.equal(pkg.scripts["build:pagefind"], "node scripts/build-pagefind.js");
    assert.ok(pkg.devDependencies?.pagefind, "pagefind must be a devDependency");
  });

  test("index.html mounts Component UI trigger and modal", () => {
    const html = fs.readFileSync(path.join(ROOT_DIR, "index.html"), "utf8");
    assert.ok(html.includes("pagefind-component-ui.css"));
    assert.ok(html.includes("pagefind-component-ui.js"));
    assert.ok(html.includes("<pagefind-modal-trigger"));
    assert.ok(html.includes("<pagefind-modal"));
    assert.ok(html.includes("site-header-search"));
  });
});
