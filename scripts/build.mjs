import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadAndValidateAll } from "./validate.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const SRC_DIR = path.join(ROOT, "src");
const DIST_DIR = path.join(ROOT, "dist");
const CONFIG_PATH = path.join(ROOT, "data", "site-config.json");
const SNAPSHOT_PATH = path.join(ROOT, "data", "snapshots", "sources-status.json");

export function buildSite() {
  const { providers, errors } = loadAndValidateAll();
  if (errors.length > 0) {
    console.error("Build aborted due to validation errors:");
    for (const err of errors) console.error(`  - ${err}`);
    process.exit(1);
  }

  const config = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
  let sourceStatus = { lastRun: null, results: {} };
  if (fs.existsSync(SNAPSHOT_PATH)) {
    sourceStatus = JSON.parse(fs.readFileSync(SNAPSHOT_PATH, "utf8"));
  }

  const verifiedDates = providers
    .map((p) => p.lastVerified)
    .filter(Boolean)
    .sort();
  const latestVerified = verifiedDates[verifiedDates.length - 1] || null;

  const compiled = {
    schemaVersion: "1.0",
    meta: {
      builtAt: new Date().toISOString(),
      latestVerified,
      providerCount: providers.length,
      modelCount: providers.reduce((sum, p) => sum + p.models.length, 0)
    },
    config,
    sourceStatus,
    providers
  };

  fs.rmSync(DIST_DIR, { recursive: true, force: true });
  fs.mkdirSync(path.join(DIST_DIR, "api"), { recursive: true });

  // Copy static frontend assets
  for (const file of ["index.html", "tokens.css", "base.css", "styles.css", "app.js"]) {
    fs.copyFileSync(path.join(SRC_DIR, file), path.join(DIST_DIR, file));
  }

  // Write GitHub Pages .nojekyll marker
  fs.writeFileSync(path.join(DIST_DIR, ".nojekyll"), "", "utf8");

  // Write compiled JSON feed for both the UI and external consumers
  fs.writeFileSync(
    path.join(DIST_DIR, "api", "uk-inference.json"),
    JSON.stringify(compiled, null, 2) + "\n",
    "utf8"
  );

  console.log(
    `Built dist/ successfully (${providers.length} providers, ${compiled.meta.modelCount} model entries).`
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  buildSite();
}
