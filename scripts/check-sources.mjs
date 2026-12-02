import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadAndValidateAll } from "./validate.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const SNAPSHOTS_DIR = path.join(ROOT, "data", "snapshots");
const STATUS_PATH = path.join(SNAPSHOTS_DIR, "sources-status.json");
const REPORT_PATH = path.join(SNAPSHOTS_DIR, "change-report.md");

const TIMEOUT_MS = 15000;
const USER_AGENT = "UK-Inference-Status-Monitor/1.0 (+https://github.com/topics/uk-ai)";

function normalizeContent(text, contentType = "") {
  if (contentType.includes("application/json")) {
    try {
      const obj = JSON.parse(text);
      return JSON.stringify(obj);
    } catch {
      return text.trim();
    }
  }
  return text
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function fetchSource(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "User-Agent": USER_AGENT,
        "Accept": "text/html,application/json;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-GB,en;q=0.9"
      }
    });
    const contentType = res.headers.get("content-type") || "";
    const body = await res.text();
    const normalized = normalizeContent(body, contentType);
    const hash = crypto.createHash("sha256").update(normalized).digest("hex").slice(0, 16);
    return {
      ok: res.ok,
      status: res.status,
      finalUrl: res.url,
      etag: res.headers.get("etag") || null,
      lastModified: res.headers.get("last-modified") || null,
      contentLength: normalized.length,
      hash,
      textSample: normalized.toLowerCase()
    };
  } catch (err) {
    return {
      ok: false,
      status: null,
      error: err.name === "AbortError" ? `Timeout after ${TIMEOUT_MS}ms` : err.message
    };
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const { providers, errors } = loadAndValidateAll();
  if (errors.length > 0) {
    console.error("Cannot check sources until provider files validate cleanly.");
    process.exit(1);
  }

  fs.mkdirSync(SNAPSHOTS_DIR, { recursive: true });
  let previous = { lastRun: null, results: {} };
  if (fs.existsSync(STATUS_PATH)) {
    try {
      previous = JSON.parse(fs.readFileSync(STATUS_PATH, "utf8"));
    } catch {
      previous = { lastRun: null, results: {} };
    }
  }

  const now = new Date().toISOString();
  const nextResults = {};
  const changedItems = [];
  const errorItems = [];

  for (const provider of providers) {
    for (const source of provider.sources) {
      if (source.monitor === false) continue;

      console.log(`Checking [${provider.id}] ${source.url} ...`);
      const prev = previous.results?.[source.url];
      const fetched = await fetchSource(source.url);

      if (fetched.error || !fetched.ok) {
        const entry = {
          providerId: provider.id,
          providerName: provider.name,
          label: source.label,
          url: source.url,
          lastChecked: now,
          status: fetched.status,
          error: fetched.error || `HTTP ${fetched.status}`,
          hash: prev?.hash || null,
          changed: false
        };
        nextResults[source.url] = entry;
        errorItems.push(entry);
        console.warn(`  ! Failed (${entry.error})`);
        continue;
      }

      const keywordMatches = {};
      for (const kw of source.watchKeywords || []) {
        keywordMatches[kw] = fetched.textSample.includes(kw.toLowerCase());
      }

      const isChanged = Boolean(prev?.hash && prev.hash !== fetched.hash);
      const entry = {
        providerId: provider.id,
        providerName: provider.name,
        label: source.label,
        url: source.url,
        lastChecked: now,
        status: fetched.status,
        etag: fetched.etag,
        lastModified: fetched.lastModified,
        contentLength: fetched.contentLength,
        hash: fetched.hash,
        previousHash: prev?.hash || null,
        changed: isChanged,
        keywordMatches
      };
      nextResults[source.url] = entry;

      if (isChanged) {
        changedItems.push(entry);
        console.log(`  * CHANGED (${prev.hash} -> ${fetched.hash})`);
      } else if (!prev?.hash) {
        console.log(`  + Baseline recorded (${fetched.hash})`);
      } else {
        console.log(`  = Unchanged (${fetched.hash})`);
      }
    }
  }

  const snapshot = {
    lastRun: now,
    summary: {
      totalChecked: Object.keys(nextResults).length,
      changedCount: changedItems.length,
      errorCount: errorItems.length
    },
    results: nextResults
  };

  fs.writeFileSync(STATUS_PATH, JSON.stringify(snapshot, null, 2) + "\n", "utf8");

  // Write human-readable Markdown change report for PRs / Issues
  const lines = [
    `# UK Inference Source Check Report`,
    ``,
    `- **Run at:** ${now}`,
    `- **Sources checked:** ${snapshot.summary.totalChecked}`,
    `- **Changed since previous baseline:** ${changedItems.length}`,
    `- **Fetch errors / blocked:** ${errorItems.length}`,
    ``
  ];

  if (changedItems.length > 0) {
    lines.push(`## Changed Sources (Manual Review Recommended)`, ``);
    for (const item of changedItems) {
      lines.push(`- **${item.providerName}** — [${item.label}](${item.url}) (\`${item.previousHash}\` -> \`${item.hash}\`)`);
      lines.push(`  - Edit file: \`data/providers/${item.providerId}.json\``);
    }
    lines.push(``);
  } else {
    lines.push(`## Changed Sources`, ``, `No monitored documentation pages changed content hash since the previous check.`, ``);
  }

  if (errorItems.length > 0) {
    lines.push(`## Fetch Warnings / Errors`, ``);
    for (const item of errorItems) {
      lines.push(`- **${item.providerName}** — [${item.label}](${item.url}): \`${item.error}\``);
    }
    lines.push(``);
  }

  fs.writeFileSync(REPORT_PATH, lines.join("\n"), "utf8");
  console.log(`\nWrote snapshot to data/snapshots/sources-status.json and data/snapshots/change-report.md`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
