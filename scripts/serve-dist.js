/**
 * Serve dist/ locally. Honors LOCUS_BASE so /writing/ can be checked.
 */

import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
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

function send(res, status, body, type = "text/plain; charset=utf-8") {
  res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store" });
  res.end(body);
}

function safeJoin(rel) {
  const resolved = path.resolve(DIST, rel);
  if (!resolved.startsWith(DIST)) return null;
  return resolved;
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
  if (filePath && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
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

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Serving ${DIST} at http://127.0.0.1:${PORT}${BASE === "/" ? "/" : BASE}`);
});
