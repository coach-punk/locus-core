import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const ROOT = process.cwd();

function waitForServer(child) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("server did not start")), 5000);
    child.stdout.on("data", (chunk) => {
      if (String(chunk).includes("Serving")) {
        clearTimeout(timer);
        resolve();
      }
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`server exited ${code}`));
    });
  });
}

test("preview server keeps files inside the output directory and sends security headers", async () => {
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), "locus-dist-"));
  const sibling = `${dist}-secret`;
  fs.mkdirSync(sibling);
  fs.writeFileSync(path.join(dist, "ok.txt"), "inside");
  fs.writeFileSync(path.join(sibling, "leak.txt"), "sibling");
  fs.symlinkSync(path.join(sibling, "leak.txt"), path.join(dist, "escape.txt"));

  const port = 4300 + Math.floor(Math.random() * 200);
  const child = spawn(process.execPath, ["scripts/serve-dist.js"], {
    cwd: ROOT,
    env: { ...process.env, LOCUS_DIST: dist, PORT: String(port), LOCUS_BASE: "/" },
    stdio: ["ignore", "pipe", "pipe"],
  });

  try {
    await waitForServer(child);
    const inside = await fetch(`http://127.0.0.1:${port}/ok.txt`);
    assert.equal(inside.status, 200);
    assert.equal(await inside.text(), "inside");
    assert.equal(inside.headers.get("x-frame-options"), "DENY");
    assert.match(inside.headers.get("content-security-policy") || "", /default-src 'self'/);

    const traversal = await fetch(`http://127.0.0.1:${port}/../${path.basename(sibling)}/leak.txt`);
    assert.equal(traversal.status, 404);

    const symlink = await fetch(`http://127.0.0.1:${port}/escape.txt`);
    assert.equal(symlink.status, 404);
  } finally {
    child.kill();
    fs.rmSync(dist, { recursive: true, force: true });
    fs.rmSync(sibling, { recursive: true, force: true });
  }
});

test("preview containment rejects a sibling directory that shares the output prefix", async () => {
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), "locus-prefix-"));
  const sibling = `${dist}-secret`;
  fs.mkdirSync(sibling);
  fs.writeFileSync(path.join(sibling, "leak.txt"), "sibling");
  process.env.LOCUS_DIST = dist;
  const { safeJoin } = await import(`../scripts/serve-dist.js?dist=${encodeURIComponent(dist)}`);
  const escaped = safeJoin(`../${path.basename(sibling)}/leak.txt`);
  assert.equal(escaped, null);
  fs.rmSync(dist, { recursive: true, force: true });
  fs.rmSync(sibling, { recursive: true, force: true });
});

test("client contact address is configurable and absent by default", () => {
  const source = fs.readFileSync(path.join(ROOT, "public/scripts/app.js"), "utf8");
  assert.match(source, /meta\[name="locus-contact"\]/);
  assert.doesNotMatch(source, /duck\.com/);
  assert.doesNotMatch(source, /yeouch/);
});
