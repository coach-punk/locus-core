import path from "node:path";
import { withBase } from "./site-config.js";

/**
 * @param {{ slug?: string, url?: string }} page
 * @returns {boolean}
 */
export function isSearchablePage(page) {
  const slug = String(page?.slug ?? "").replace(/^\/+|\/+$/g, "");
  const url = String(page?.url ?? "");
  if (
    slug === "error" ||
    url === "/error" ||
    url.startsWith("/error/") ||
    url.endsWith("/error") ||
    url.includes("/error/")
  ) {
    return false;
  }
  return true;
}

/**
 * @param {{ home?: object, pages?: object[], posts?: object[] }} input
 */
export function collectSearchRecords({ home, pages = [], posts = [] }) {
  const out = [];

  if (home?.bodyHtml) {
    out.push({
      url: home.url || withBase("/"),
      title: home.title || "Locus",
      description: home.description || "",
      bodyHtml: home.bodyHtml,
    });
  }

  for (const page of pages) {
    if (!isSearchablePage(page)) continue;
    if (page.slug === "home") continue; // home comes from home.json
    out.push({
      url: page.url,
      title: page.title || page.slug || page.url,
      description: page.description || "",
      bodyHtml: page.bodyHtml || "",
    });
  }

  for (const post of posts) {
    out.push({
      url: post.url,
      title: post.title || post.url,
      description: post.description || "",
      bodyHtml: post.bodyHtml || "",
    });
  }

  return out;
}

/**
 * Minimal HTML document Pagefind can index. Result URL follows file path.
 * @param {{ url: string, title: string, description?: string, bodyHtml: string }} record
 */
export function renderCorpusHtml(record) {
  const title = String(record.title || "Untitled");
  const description = String(record.description || "");
  const body = String(record.bodyHtml || "");
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeXml(title)}</title>
  ${description ? `<meta name="description" content="${escapeXml(description)}" />` : ""}
</head>
<body>
  <main data-pagefind-body>
    <h1>${escapeXml(title)}</h1>
    ${body}
  </main>
</body>
</html>
`;
}

/**
 * @param {string} url
 * @param {string} corpusRoot
 */
export function urlToCorpusPath(url, corpusRoot) {
  let pathname = String(url || "/")
    .split("?")[0]
    .split("#")[0];
  if (!pathname.startsWith("/")) pathname = `/${pathname}`;
  pathname = pathname.replace(/\/+$/, "") || "";
  if (pathname === "" || pathname === "/") {
    return path.join(corpusRoot, "index.html");
  }
  const parts = pathname.replace(/^\//, "").split("/");
  return path.join(corpusRoot, ...parts, "index.html");
}

function escapeXml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
