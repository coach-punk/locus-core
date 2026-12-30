import path from "node:path";

/**
 * @param {string} filePath
 * @param {string} rootDir
 * @returns {"chrome" | "content" | "generated" | "ignored" | "other"}
 */
export function classifyPath(filePath, rootDir) {
  const abs = path.resolve(filePath);
  const root = path.resolve(rootDir);
  let rel = path.relative(root, abs).split(path.sep).join("/");
  if (rel.startsWith("../") || path.isAbsolute(rel)) return "other";

  if (
    rel === ".llm-wiki" ||
    rel.startsWith(".llm-wiki/") ||
    rel === "content" ||
    rel.startsWith("content/") ||
    rel === "node_modules" ||
    rel.startsWith("node_modules/") ||
    rel === "dist" ||
    rel.startsWith("dist/") ||
    rel === "public/pagefind" ||
    rel.startsWith("public/pagefind/")
  ) {
    return "ignored";
  }

  if (rel.startsWith("pages/year/") || rel === "pages/year") {
    return "generated";
  }

  if (
    rel.startsWith("templates/") ||
    rel === "public/skeleton.css" ||
    rel.startsWith("public/scripts/")
  ) {
    return "chrome";
  }

  if (rel.startsWith("pages/") || rel.startsWith("prose/") || rel.startsWith("samples/")) {
    return "content";
  }

  return "other";
}
