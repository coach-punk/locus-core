/**
 * Site path, origin, and content-profile helpers.
 * Default build stays at `/`. Set LOCUS_BASE=/writing/ for generationx.dev.
 */

import fs from "node:fs";
import path from "node:path";

export function normalizeBase(raw = process.env.LOCUS_BASE || "/") {
  let base = String(raw ?? "/").trim() || "/";
  if (!base.startsWith("/")) base = `/${base}`;
  if (!base.endsWith("/")) base = `${base}/`;
  return base.replace(/\/{2,}/g, "/");
}

export function siteOrigin() {
  return String(process.env.LOCUS_SITE_URL || "https://locusonx.com").replace(/\/$/, "");
}

export function isDemoProfile() {
  return process.env.LOCUS_PROFILE === "demo";
}

function useSampleContent(rootDir = path.resolve(".")) {
  if (isDemoProfile()) return true;
  return !fs.existsSync(path.join(rootDir, "pages")) && !fs.existsSync(path.join(rootDir, "prose"));
}

export function contentDirs() {
  return useSampleContent() ? ["samples/pages", "samples/prose"] : ["pages", "prose"];
}

export function pagesDir() {
  return useSampleContent() ? "samples/pages" : "pages";
}

export function proseDir() {
  return useSampleContent() ? "samples/prose" : "prose";
}

export function publicOutDir(rootDir = path.resolve(".")) {
  return isDemoProfile()
    ? path.join(rootDir, ".cache", "demo-public")
    : path.join(rootDir, "public");
}

export function yearArchiveDir(rootDir = path.resolve(".")) {
  if (isDemoProfile()) return path.join(rootDir, ".cache", "demo-year");
  if (useSampleContent(rootDir)) return path.join(rootDir, ".cache", "year");
  return path.join(rootDir, "pages", "year");
}

/**
 * Prefix a root-relative URL with the configured base path.
 * Leaves protocol, hash, and already-prefixed URLs unchanged.
 */
export function withBase(url, base = normalizeBase()) {
  const value = String(url ?? "");
  if (!value || base === "/") return value;
  if (/^(https?:|mailto:|tel:|data:|#)/i.test(value)) return value;
  if (value.startsWith("//")) return value;

  const prefix = base.endsWith("/") ? base.slice(0, -1) : base;
  if (value === "/") return `${prefix}/`;
  if (value.startsWith("/?") || value.startsWith("/#")) return `${prefix}${value}`;
  if (value === prefix || value.startsWith(`${prefix}/`)) return value;
  if (value.startsWith("/")) return `${prefix}${value}`;
  return value;
}

export function stripBase(pathname, base = normalizeBase()) {
  const pathName = String(pathname ?? "") || "/";
  if (base === "/") return pathName;
  const prefix = base.endsWith("/") ? base.slice(0, -1) : base;
  if (pathName === prefix) return "/";
  if (pathName.startsWith(`${prefix}/`)) {
    const rest = pathName.slice(prefix.length);
    return rest || "/";
  }
  return pathName;
}

export function publicUrl(sitePath, base = normalizeBase(), origin = siteOrigin()) {
  return `${origin}${withBase(sitePath, base)}`;
}

/**
 * Prefix root-relative href/src URLs in an HTML snippet.
 */
export function prefixHtmlUrls(html, base = normalizeBase()) {
  if (!html || base === "/") return String(html ?? "");
  return String(html).replace(
    /\s(href|src)=["'](\/[^"']*)["']/gi,
    (_match, attr, url) => ` ${attr}="${withBase(url, base)}"`,
  );
}
