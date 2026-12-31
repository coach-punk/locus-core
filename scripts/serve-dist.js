/**
 * Serve dist/ locally. Honors LOCUS_BASE so /writing/ can be checked.
 */

import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { normalizeBase, stripBase } from "./site-config.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST = path.resolve(ROOT, process.env.LOCUS_DIST || "dist");
const BASE = normalizeBase();
const PORT = Number(process.env.PORT || 4173);

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".wasm": "application/wasm",
  ".webmanifest": "application/manifest+json",
};

const SECURITY_HEADERS = {
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy":
    "accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
};

function send(res, status, body, type = "text/plain; charset=utf-8") {
  res.writeHead(status, {
    "Content-Type": type,
    "Cache-Control": "no-store",
    ...SECURITY_HEADERS,
  });
  res.end(body);
}

function containedPath(root, candidate) {
  const rel = path.relative(root, candidate);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

export function safeJoin(rel) {
  const resolved = path.resolve(DIST, rel);
  if (!containedPath(DIST, resolved)) return null;
  if (!fs.existsSync(resolved)) return resolved;
  const realRoot = fs.realpathSync(DIST);
  const realFile = fs.realpathSync(resolved);
  if (!containedPath(realRoot, realFile)) return null;
  return realFile;
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || "/", `http://127.0.0.1:${PORT}`);
  if (BASE !== "/" && url.pathname !== BASE.slice(0, -1) && !url.pathname.startsWith(BASE)) {
    send(res, 404, "Not found");
    return;
  }

  let rel = stripBase(url.pathname, BASE);
  if (rel.endsWith("/")) rel += "index.html";
  if (rel === "/") rel = "/index.html";

  const filePath = safeJoin(rel.replace(/^\//, ""));
  if (filePath === null) {
    send(res, 404, "Not found");
    return;
  }
  if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    const ext = path.extname(filePath);
    send(res, 200, fs.readFileSync(filePath), TYPES[ext] || "application/octet-stream");
    return;
  }

  const indexPath = path.join(DIST, "index.html");
  if (fs.existsSync(indexPath)) {
    send(res, 200, fs.readFileSync(indexPath), TYPES[".html"]);
    return;
  }
  send(res, 404, "Not found");
});

const entry = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : "";
if (entry === import.meta.url) {
  server.listen(PORT, "127.0.0.1", () => {
    console.log(`Serving ${DIST} at http://127.0.0.1:${PORT}${BASE === "/" ? "/" : BASE}`);
  });
}
