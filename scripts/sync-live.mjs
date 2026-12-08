import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const PROVIDERS_DIR = path.join(ROOT, "data", "providers");
const SNAPSHOTS_DIR = path.join(ROOT, "data", "snapshots");
const LIVE_REPORT_PATH = path.join(SNAPSHOTS_DIR, "live-sync-report.json");

const APPLY = process.argv.includes("--apply");
const FORCE_VERIFY = process.argv.includes("--force-verify");
const TODAY = new Date().toISOString().slice(0, 10);
const HEADERS = {
  "User-Agent": "UK-Inference-Status-Sync/1.0 (+https://github.com/topics/uk-ai)",
  "Accept": "text/html,application/json;q=0.9,*/*;q=0.8",
  "Accept-Language": "en-GB,en;q=0.9"
};

function stripTags(html) {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

function slugify(str) {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function inferFamily(modelId, fallback = "Other") {
  const id = modelId.toLowerCase();
  if (id.includes("claude") || id.includes("anthropic")) return "Anthropic";
  if (id.includes("gpt") || id.includes("o1") || id.includes("o3") || id.includes("o4") || id.includes("text-embedding")) return "OpenAI";
  if (id.includes("gemini") || id.includes("gemma") || id.includes("chirp") || id.includes("imagen") || id.includes("veo")) return "Google";
  if (id.includes("llama") || id.includes("meta")) return "Meta";
  if (id.includes("nova") || id.includes("titan") || id.includes("amazon")) return "Amazon";
  if (id.includes("mistral") || id.includes("mixtral") || id.includes("ministral") || id.includes("devstral") || id.includes("voxtral") || id.includes("magistral")) return "Mistral";
  if (id.includes("cohere") || id.includes("command") || id.includes("embed-")) return "Cohere";
  if (id.includes("deepseek")) return "DeepSeek";
  if (id.includes("granite") || id.includes("ibm")) return "IBM";
  if (id.includes("qwen")) return "Alibaba";
  if (id.includes("grok")) return "xAI";
  if (id.includes("nemotron")) return "NVIDIA";
  return fallback;
}

function inferModalities(text) {
  const s = text.toLowerCase();
  const mods = new Set();
  if (s.includes("embed")) mods.add("embedding");
  if (s.includes("chirp") || s.includes("voice") || s.includes("voxtral") || s.includes("audio")) mods.add("audio");
  if (s.includes("imagen") || s.includes("flux") || s.includes("canvas")) mods.add("image");
  if (s.includes("multimodal") || s.includes("vl") || s.includes("vision") || s.includes("gemini") || s.includes("gpt-4o") || s.includes("gpt-4.1") || s.includes("nova")) mods.add("multimodal");
  if (s.includes("code") || s.includes("coder") || s.includes("devstral") || s.includes("gemini") || s.includes("claude") || s.includes("gpt-4")) mods.add("code");
  if (s.includes("argon") || s.includes("thinking") || s.includes("flash") || s.includes("reasoning") || s.includes("sonnet")) mods.add("reasoning");
  if (!mods.has("embedding") && !mods.has("audio") && !mods.has("image")) mods.add("chat");
  return [...mods];
}

function normalizeModelForDiff(m) {
  const { lastVerified, ...rest } = m;
  return JSON.stringify(rest);
}

/**
 * Safely merges script-discovered PAYG UK models into a provider JSON file
 * without EVER overwriting entries marked `source: "manual"`.
 * Only writes changes when models actually change (added/removed/updated)
 * unless `--force-verify` is passed, preventing noisy timestamp-only PRs.
 */
function mergeScriptModels(providerId, discoveredModels) {
  const filePath = path.join(PROVIDERS_DIR, `${providerId}.json`);
  const provider = JSON.parse(fs.readFileSync(filePath, "utf8"));
  const manualModels = provider.models.filter((m) => m.source === "manual");
  const prevScriptModels = provider.models.filter((m) => m.source === "script");
  const manualIds = new Set(manualModels.map((m) => m.id));

  const nextScriptModels = discoveredModels.filter((m) => !manualIds.has(m.id));
  const prevIds = new Set(prevScriptModels.map((m) => m.id));
  const nextIds = new Set(nextScriptModels.map((m) => m.id));

  const added = [...nextIds].filter((id) => !prevIds.has(id));
  const removed = [...prevIds].filter((id) => !nextIds.has(id));

  const prevSig = prevScriptModels.map(normalizeModelForDiff).sort().join("\n");
  const nextSig = nextScriptModels.map(normalizeModelForDiff).sort().join("\n");
  const changed = prevSig !== nextSig;

  if (APPLY && (changed || FORCE_VERIFY)) {
    provider.models = [...manualModels, ...nextScriptModels];
    provider.lastVerified = TODAY;
    fs.writeFileSync(filePath, JSON.stringify(provider, null, 2) + "\n", "utf8");
  }

  return {
    changed,
    applied: APPLY && (changed || FORCE_VERIFY),
    manualKept: manualModels.length,
    scriptCount: nextScriptModels.length,
    added,
    removed
  };
}

/**
 * 1. Google Cloud Vertex AI — live HTML table parser for London (europe-west2)
 */
async function syncGoogleVertex() {
  const url = "https://docs.cloud.google.com/gemini-enterprise-agent-platform/resources/locations";
  try {
    const res = await fetch(url, { redirect: "follow", headers: HEADERS });
    if (!res.ok) return { status: "error", message: `HTTP ${res.status}` };
    const html = await res.text();

    const discovered = [];
    const seen = new Set();
    const tableRe = /<table[\s\S]*?<\/table>/gi;
    let m;
    while ((m = tableRe.exec(html)) !== null) {
      const tbl = m[0];
      if (!tbl.includes("europe-west2")) continue;
      const rows = [...tbl.matchAll(/<tr[\s\S]*?<\/tr>/gi)].map((r) =>
        [...r[0].matchAll(/<t[hd][\s\S]*?<\/t[hd]>/gi)].map((c) => c[0])
      );
      if (rows.length < 2) continue;
      const headers = rows[0].map(stripTags);
      const lonIdx = headers.findIndex((h) => h.includes("europe-west2"));
      if (lonIdx < 0) continue;

      for (const row of rows.slice(1)) {
        if (row.length <= lonIdx) continue;
        const cellHtml = row[lonIdx];
        if (!/aria-label="Supported"|compare-yes/i.test(cellHtml)) continue;
        const rawLabel = stripTags(row[0]);
        const idMatch = rawLabel.match(/\(([a-z0-9._-]+)\)\s*$/i);
        const id = idMatch ? idMatch[1] : slugify(rawLabel);
        const name = idMatch ? rawLabel.replace(/\s*\([a-z0-9._-]+\)\s*$/i, "").trim() : rawLabel;
        if (!id || seen.has(id)) continue;
        seen.add(id);

        discovered.push({
          id,
          name,
          family: inferFamily(`${name} ${id}`, "Google"),
          modalities: inferModalities(`${name} ${id}`),
          billingModel: "payg",
          ukInference: "confirmed",
          deploymentType: "Pay-as-you-go single-region endpoint (europe-west2)",
          regions: ["europe-west2"],
          status: "available",
          notes: "Parsed live from Google Cloud's London (`europe-west2`) endpoint locations table.",
          source: "script",
          lastVerified: TODAY
        });
      }
    }

    const merged = discovered.length > 0 ? mergeScriptModels("gcp-vertex-ai", discovered) : null;
    return { status: "ok", method: "html-table-parse", count: discovered.length, merged, models: discovered.map((x) => x.id) };
  } catch (err) {
    return { status: "error", message: err.message };
  }
}

/**
 * 2. Microsoft Azure AI Foundry — live HTML table parser for Standard/Regional PAYG in uksouth/ukwest
 *    (strictly ignores Global Standard, Data Zone, Batch, and Provisioned Managed PTU tables!)
 */
async function syncAzureFoundry() {
  const url = "https://learn.microsoft.com/en-us/azure/foundry/foundry-models/concepts/models-sold-directly-by-azure-region-availability";
  try {
    const res = await fetch(url, { redirect: "follow", headers: HEADERS });
    if (!res.ok) return { status: "error", message: `HTTP ${res.status}` };
    const html = await res.text();

    const discovered = [];
    const seen = new Set();
    const tokenRe = /<h([2-4])[^>]*>([\s\S]*?)<\/h\1>|<section[^>]*id="(tabpanel_[^"]*_az-europe)"[^>]*>([\s\S]*?)<\/section>/gi;
    let m;
    let lastH2 = "";

    while ((m = tokenRe.exec(html)) !== null) {
      if (m[1]) {
        if (m[1] === "2") lastH2 = stripTags(m[2]);
        continue;
      }
      // Strictly match ONLY Standard/Regional (PAYG) sections — exclude Global, Data Zone, Provisioned, Batch
      if (!/^Standard\/Regional$/i.test(lastH2.trim())) continue;

      const body = m[4];
      const rows = [...body.matchAll(/<tr[\s\S]*?<\/tr>/gi)].map((r) =>
        [...r[0].matchAll(/<t[hd][\s\S]*?<\/t[hd]>/gi)].map((c) => stripTags(c[0]))
      );
      if (rows.length < 2) continue;
      const headers = rows[0];
      const ukS = headers.findIndex((h) => /^uksouth$/i.test(h.trim()));
      const ukW = headers.findIndex((h) => /^ukwest$/i.test(h.trim()));

      for (const row of rows.slice(1)) {
        const regions = [];
        if (ukS >= 0 && row[ukS] && /✅|✔|✓|yes/i.test(row[ukS])) regions.push("uksouth");
        if (ukW >= 0 && row[ukW] && /✅|✔|✓|yes/i.test(row[ukW])) regions.push("ukwest");
        if (regions.length === 0) continue;

        const modelName = row[0];
        const version = row[1] || "";
        const id = slugify(modelName);
        if (!id || seen.has(id)) continue;
        seen.add(id);

        discovered.push({
          id,
          name: version ? `${modelName} (${version})` : modelName,
          family: inferFamily(modelName, "OpenAI"),
          modalities: inferModalities(modelName),
          billingModel: "payg",
          ukInference: "confirmed",
          deploymentType: `Standard/Regional PAYG (${regions.join(", ")})`,
          regions,
          status: "available",
          notes: `Parsed live from Microsoft Learn's Standard/Regional table (${regions.join(", ")}). Select Standard, not Global Standard.`,
          source: "script",
          lastVerified: TODAY
        });
      }
    }

    const merged = discovered.length > 0 ? mergeScriptModels("azure-ai-foundry", discovered) : null;
    return { status: "ok", method: "html-table-parse", count: discovered.length, merged, models: discovered.map((x) => x.id) };
  } catch (err) {
    return { status: "error", message: err.message };
  }
}

/**
 * 3. IBM watsonx.ai (eu-gb) — live public JSON API
 */
async function syncIbmWatsonx() {
  const url = "https://eu-gb.ml.cloud.ibm.com/ml/v1/foundation_model_specs?version=2024-09-16";
  try {
    const res = await fetch(url, { headers: HEADERS });
    if (!res.ok) return { status: "error", message: `HTTP ${res.status}` };
    const payload = await res.json();
    const resources = Array.isArray(payload.resources) ? payload.resources : [];
    const activeModels = resources
      .filter((r) => !(r.lifecycle || []).some((l) => l.id === "withdrawn"))
      .map((r) => {
        const tasks = (r.tasks || []).map((t) => t.id);
        const modalities = new Set(inferModalities(r.model_id));
        if (tasks.includes("embedding")) modalities.add("embedding");
        if (tasks.includes("code")) modalities.add("code");
        return {
          id: r.model_id,
          name: r.label || r.model_id,
          family: inferFamily(r.model_id, r.provider || "IBM"),
          modalities: [...modalities],
          billingModel: "payg",
          ukInference: "confirmed",
          deploymentType: "Managed Pay-per-token (eu-gb)",
          regions: ["eu-gb"],
          status: "available",
          notes: "Verified live from `eu-gb.ml.cloud.ibm.com/ml/v1/foundation_model_specs`.",
          source: "script",
          lastVerified: TODAY
        };
      });

    const merged = activeModels.length > 0 ? mergeScriptModels("ibm-watsonx", activeModels) : null;
    return { status: "ok", method: "live-json-api", count: activeModels.length, merged, models: activeModels.map((m) => m.id) };
  } catch (err) {
    return { status: "error", message: err.message };
  }
}

/**
 * 4. Amazon Bedrock (eu-west-2) — AWS CLI (gold standard for single-region ON_DEMAND)
 *    with public AWS Pricing API JSON fallback report.
 */
async function syncAwsBedrock() {
  try {
    const raw = execFileSync(
      "aws",
      [
        "bedrock",
        "list-foundation-models",
        "--region",
        "eu-west-2",
        "--by-inference-type",
        "ON_DEMAND",
        "--output",
        "json"
      ],
      { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 20000 }
    );
    const data = JSON.parse(raw);
    const activeModels = (data.modelSummaries || [])
      .filter((m) => m.modelLifecycle?.status !== "LEGACY")
      .map((m) => ({
        id: m.modelId,
        name: m.modelName || m.modelId,
        family: inferFamily(m.modelId, m.providerName || "AWS"),
        modalities: inferModalities(`${m.modelName} ${m.modelId} ${(m.outputModalities || []).join(" ")}`),
        billingModel: "payg",
        ukInference: "confirmed",
        deploymentType: "On-Demand PAYG (eu-west-2 CLI verified)",
        regions: ["eu-west-2"],
        status: "available",
        notes: "Verified via AWS CLI `list-foundation-models --region eu-west-2 --by-inference-type ON_DEMAND`.",
        source: "script",
        lastVerified: TODAY
      }));

    const merged = activeModels.length > 0 ? mergeScriptModels("aws-bedrock", activeModels) : null;
    return { status: "ok", method: "aws-cli", count: activeModels.length, merged, models: activeModels.slice(0, 15).map((m) => m.id) };
  } catch {
    // Public AWS Pricing API fallback (read-only signal; warns to verify single-region vs eu.* profile via AWS CLI)
    try {
      const urls = [
        "https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonBedrock/current/eu-west-2/index.json",
        "https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonBedrockFoundationModels/current/eu-west-2/index.json"
      ];
      const models = new Set();
      for (const u of urls) {
        const res = await fetch(u, { headers: HEADERS });
        if (!res.ok) continue;
        const j = await res.json();
        for (const p of Object.values(j.products || {})) {
          const a = p.attributes || {};
          if (!a.model || a.feature !== "On-demand Inference") continue;
          const usage = a.usagetype || "";
          const inf = a.inferenceType || "";
          if (/global|geo|cross-region|batch|reserved|provisioned/i.test(`${usage} ${inf}`)) continue;
          if (!/input tokens|output tokens|embedding/i.test(inf)) continue;
          models.add(`${a.model}${a.provider ? ` (${a.provider})` : ""}`);
        }
      }
      return {
        status: "ok-report-only",
        method: "aws-public-pricing-json",
        note: "AWS CLI not authenticated; reporting On-Demand eu-west-2 pricing catalog SKUs (run `aws configure` + `--apply` for exact single-region model IDs).",
        count: models.size,
        sampleModels: [...models].sort().slice(0, 20)
      };
    } catch (err) {
      return { status: "skipped", message: `AWS CLI unavailable and pricing fallback failed (${err.message})` };
    }
  }
}

async function main() {
  fs.mkdirSync(SNAPSHOTS_DIR, { recursive: true });
  console.log(`Running live UK PAYG catalog parsers (apply=${APPLY})...\n`);

  const report = {
    runAt: new Date().toISOString(),
    apply: APPLY,
    policy: "UK-resident pay-as-you-go (PAYG / On-Demand / Standard Regional) only; excludes provisioned throughput and dedicated clusters.",
    providers: {
      "gcp-vertex-ai": await syncGoogleVertex(),
      "azure-ai-foundry": await syncAzureFoundry(),
      "ibm-watsonx": await syncIbmWatsonx(),
      "aws-bedrock": await syncAwsBedrock()
    }
  };

  fs.writeFileSync(LIVE_REPORT_PATH, JSON.stringify(report, null, 2) + "\n", "utf8");
  console.log(JSON.stringify(report, null, 2));
  console.log(`\nSaved live sync report to data/snapshots/live-sync-report.json`);
  if (!APPLY) {
    console.log(`Tip: re-run with \`npm run sync-live -- --apply\` to update script-managed models in data/providers/*.json.`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
