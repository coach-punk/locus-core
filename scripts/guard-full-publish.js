/**
 * Refuse to treat the full-content Worker config as the default publish path.
 */

if (process.env.LOCUS_SERVE_FULL !== "1") {
  console.error(
    "Full-content publish is opt-in. Set LOCUS_SERVE_FULL=1 and use wrangler.full.jsonc.",
  );
  process.exit(1);
}

console.log("Full-content opt-in accepted.");
