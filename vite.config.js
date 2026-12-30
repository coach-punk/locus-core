import { execSync } from "node:child_process";
import path from "node:path";
import { lazyPlugins } from "vite-plus";
import { classifyPath } from "./scripts/path-class.js";
import { isDemoProfile, normalizeBase } from "./scripts/site-config.js";

const ROOT = path.resolve(".");
const DEBOUNCE_MS = 300;

function runOkf(mode) {
  const arg = mode === "targeted" ? " --mode=targeted" : "";
  execSync(`node scripts/build-okf.js${arg}`, { stdio: "inherit" });
}

export default {
  base: normalizeBase(),
  publicDir: isDemoProfile() ? ".cache/demo-public" : "public",
  staged: {
    "*": "vp check --fix",
  },
  fmt: {},
  lint: {
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    rules: { "vite-plus/prefer-vite-plus-imports": "error" },
    options: { typeAware: true, typeCheck: true },
  },
  test: {
    // Vitest v4 compatibility: preserve mock call history.
    // Remove after tests no longer rely on calls from setup or earlier tests.
    // https://viteplus.dev/guide/vitest-v5#remove-unneeded-compatibility-settings
    // https://vitest.dev/guide/migration/#clearmocks-is-enabled-by-default
    clearMocks: false,
  },
  // Single-app config (no test.projects). configureServer below is for vp dev only;
  // Vitest sharedViteServer review does not apply: https://vitest.dev/guide/migration/#inline-projects-share-the-vite-server-by-default
  plugins: lazyPlugins(() => [
    {
      name: "okf-and-checker-plugin",
      buildStart() {
        runOkf("full");
      },
      configureServer(server) {
        try {
          runOkf("full");
        } catch {
          console.warn("⚠️ [OKF Dev Notice] Initial build-okf check reported warnings.");
        }

        let timer = null;
        let running = false;
        let pending = false;

        const scheduleTargeted = (file) => {
          console.log(`\n🔄 Content changed (${file}) — targeted OKF refresh...`);
          if (timer) clearTimeout(timer);
          timer = setTimeout(() => {
            timer = null;
            if (running) {
              pending = true;
              return;
            }
            running = true;
            try {
              runOkf("targeted");
            } catch {
              console.warn("⚠️ [OKF Dev Notice] Targeted refresh reported warnings.");
            } finally {
              running = false;
              if (pending) {
                pending = false;
                scheduleTargeted(file);
              }
            }
          }, DEBOUNCE_MS);
        };

        server.watcher.on("change", (file) => {
          const kind = classifyPath(file, ROOT);
          if (kind !== "content") return;
          scheduleTargeted(file);
        });
      },
    },
  ]),
};
