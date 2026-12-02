import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const PROVIDERS_DIR = path.join(ROOT, "data", "providers");
const SITE_CONFIG_PATH = path.join(ROOT, "data", "site-config.json");

const VALID_CATEGORIES = new Set([
  "uk-sovereign",
  "hyperscaler",
  "enterprise-cloud",
  "direct-lab",
  "edge-cloud"
]);

const VALID_RESIDENCY_STATUS = new Set([
  "uk-sovereign",
  "uk-regional-inference",
  "storage-only-caveat",
  "no-uk-inference"
]);

const VALID_ZDR = new Set([
  "default",
  "configurable",
  "enterprise-only",
  "not-guaranteed",
  "unknown"
]);

const VALID_REGION_STATUS = new Set([
  "active",
  "limited",
  "storage-only",
  "unavailable"
]);

const VALID_SOURCE_TYPES = new Set([
  "model-matrix",
  "residency-docs",
  "api-docs",
  "status-page",
  "pricing"
]);

const VALID_MODALITIES = new Set([
  "chat",
  "reasoning",
  "multimodal",
  "embedding",
  "image",
  "audio",
  "code"
]);

const VALID_UK_INFERENCE = new Set(["confirmed", "caveat"]);
const VALID_BILLING = new Set(["payg"]);
const VALID_MODEL_STATUS = new Set([
  "available",
  "preview",
  "limited",
  "deprecated"
]);
const VALID_MODEL_SOURCE = new Set(["manual", "script"]);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidUrl(value) {
  try {
    const u = new URL(value);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

export function validateProvider(provider, fileName) {
  const errors = [];
  const prefix = `${fileName}:`;

  if (!provider || typeof provider !== "object") {
    return [`${prefix} root must be a JSON object`];
  }

  const expectedId = path.basename(fileName, ".json");
  if (typeof provider.id !== "string" || !/^[a-z0-9-]+$/.test(provider.id)) {
    errors.push(`${prefix} invalid id "${provider.id}"`);
  } else if (provider.id !== expectedId) {
    errors.push(`${prefix} id "${provider.id}" must match filename "${expectedId}"`);
  }

  for (const field of ["name", "vendor", "summary", "jurisdiction"]) {
    if (typeof provider[field] !== "string" || provider[field].trim() === "") {
      errors.push(`${prefix} missing non-empty string field "${field}"`);
    }
  }

  if (!VALID_CATEGORIES.has(provider.category)) {
    errors.push(`${prefix} invalid category "${provider.category}"`);
  }
  if (!VALID_RESIDENCY_STATUS.has(provider.ukResidencyStatus)) {
    errors.push(`${prefix} invalid ukResidencyStatus "${provider.ukResidencyStatus}"`);
  }
  if (!DATE_RE.test(provider.lastVerified || "")) {
    errors.push(`${prefix} lastVerified must be YYYY-MM-DD`);
  }

  // Regions
  if (!Array.isArray(provider.regions) || provider.regions.length === 0) {
    errors.push(`${prefix} regions must be a non-empty array`);
  } else {
    provider.regions.forEach((r, idx) => {
      if (!r.code || !r.location) {
        errors.push(`${prefix} regions[${idx}] missing code or location`);
      }
      if (!VALID_REGION_STATUS.has(r.status)) {
        errors.push(`${prefix} regions[${idx}] invalid status "${r.status}"`);
      }
    });
  }

  // Residency guarantee
  const rg = provider.residencyGuarantee;
  if (!rg || typeof rg !== "object") {
    errors.push(`${prefix} missing residencyGuarantee object`);
  } else {
    if (typeof rg.dataAtRestInUk !== "boolean") {
      errors.push(`${prefix} residencyGuarantee.dataAtRestInUk must be boolean`);
    }
    if (typeof rg.inferenceInUk !== "boolean") {
      errors.push(`${prefix} residencyGuarantee.inferenceInUk must be boolean`);
    }
    if (!VALID_ZDR.has(rg.zeroDataRetention)) {
      errors.push(`${prefix} invalid residencyGuarantee.zeroDataRetention "${rg.zeroDataRetention}"`);
    }
    if (typeof rg.notes !== "string" || !rg.notes.trim()) {
      errors.push(`${prefix} residencyGuarantee.notes must be a non-empty string`);
    }
  }

  // Gotchas
  if (!Array.isArray(provider.gotchas)) {
    errors.push(`${prefix} gotchas must be an array`);
  }

  // Sources
  if (!Array.isArray(provider.sources) || provider.sources.length === 0) {
    errors.push(`${prefix} sources must be a non-empty array`);
  } else {
    provider.sources.forEach((s, idx) => {
      if (!s.label || typeof s.label !== "string") {
        errors.push(`${prefix} sources[${idx}] missing label`);
      }
      if (!isValidUrl(s.url)) {
        errors.push(`${prefix} sources[${idx}] invalid URL "${s.url}"`);
      }
      if (!VALID_SOURCE_TYPES.has(s.type)) {
        errors.push(`${prefix} sources[${idx}] invalid type "${s.type}"`);
      }
    });
  }

  // Models
  if (!Array.isArray(provider.models)) {
    errors.push(`${prefix} models must be an array`);
  } else {
    const seenModelIds = new Set();
    provider.models.forEach((m, idx) => {
      const mp = `${prefix} models[${idx}] (${m.id || "unnamed"}):`;
      if (!m.id || typeof m.id !== "string") errors.push(`${mp} missing id`);
      if (seenModelIds.has(m.id)) errors.push(`${mp} duplicate model id "${m.id}"`);
      seenModelIds.add(m.id);

      if (!m.name || typeof m.name !== "string") errors.push(`${mp} missing name`);
      if (!m.family || typeof m.family !== "string") errors.push(`${mp} missing family`);
      if (!m.deploymentType || typeof m.deploymentType !== "string") {
        errors.push(`${mp} missing deploymentType`);
      }
      if (!Array.isArray(m.modalities) || m.modalities.length === 0) {
        errors.push(`${mp} modalities must be a non-empty array`);
      } else {
        for (const mod of m.modalities) {
          if (!VALID_MODALITIES.has(mod)) {
            errors.push(`${mp} invalid modality "${mod}"`);
          }
        }
      }
      if (!VALID_BILLING.has(m.billingModel)) {
        errors.push(`${mp} billingModel must be "payg" (provisioned throughput / dedicated clusters are excluded)`);
      }
      if (!VALID_UK_INFERENCE.has(m.ukInference)) {
        errors.push(`${mp} invalid ukInference "${m.ukInference}" (non-UK models belong in provider gotchas, not models[])`);
      }
      if (!VALID_MODEL_STATUS.has(m.status)) {
        errors.push(`${mp} invalid status "${m.status}"`);
      }
      if (!VALID_MODEL_SOURCE.has(m.source)) {
        errors.push(`${mp} invalid source "${m.source}"`);
      }
      if (!DATE_RE.test(m.lastVerified || "")) {
        errors.push(`${mp} lastVerified must be YYYY-MM-DD`);
      }
    });
  }

  return errors;
}

export function loadAndValidateAll() {
  const files = fs
    .readdirSync(PROVIDERS_DIR)
    .filter((f) => f.endsWith(".json"))
    .sort();

  const providers = [];
  const allErrors = [];
  const seenProviderIds = new Set();

  for (const file of files) {
    const fullPath = path.join(PROVIDERS_DIR, file);
    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(fullPath, "utf8"));
    } catch (err) {
      allErrors.push(`${file}: invalid JSON (${err.message})`);
      continue;
    }

    const errs = validateProvider(parsed, file);
    if (errs.length > 0) {
      allErrors.push(...errs);
    } else {
      if (seenProviderIds.has(parsed.id)) {
        allErrors.push(`${file}: duplicate provider id "${parsed.id}"`);
      }
      seenProviderIds.add(parsed.id);
      providers.push(parsed);
    }
  }

  if (fs.existsSync(SITE_CONFIG_PATH)) {
    try {
      const cfg = JSON.parse(fs.readFileSync(SITE_CONFIG_PATH, "utf8"));
      if (cfg.pinnedProviders !== undefined) {
        if (!Array.isArray(cfg.pinnedProviders)) {
          allErrors.push("site-config.json: pinnedProviders must be an array of provider IDs");
        } else {
          for (const id of cfg.pinnedProviders) {
            if (!seenProviderIds.has(id)) {
              allErrors.push(`site-config.json: pinnedProviders references unknown provider id "${id}"`);
            }
          }
        }
      }
    } catch (err) {
      allErrors.push(`site-config.json: invalid JSON (${err.message})`);
    }
  }

  return { providers, errors: allErrors };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { providers, errors } = loadAndValidateAll();
  if (errors.length > 0) {
    console.error(`Validation failed with ${errors.length} error(s):`);
    for (const err of errors) console.error(`  - ${err}`);
    process.exit(1);
  }
  const totalModels = providers.reduce((sum, p) => sum + p.models.length, 0);
  console.log(`Validation passed: ${providers.length} providers, ${totalModels} model entries.`);
}
