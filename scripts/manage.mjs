import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadAndValidateAll } from "./validate.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const PROVIDERS_DIR = path.join(ROOT, "data", "providers");
const TODAY = new Date().toISOString().slice(0, 10);

const [, , command, arg1, ...rest] = process.argv;

function printHelp() {
  console.log(`
UK Inference Status — Manual Management CLI

Usage:
  npm run manage -- list
      List all providers, statuses, model counts, and last verification dates.

  npm run manage -- verify <provider-id> [--all-models]
      Update lastVerified to today (${TODAY}) for a provider (and optionally all its models).

  npm run manage -- add-provider <provider-id>
      Scaffold a new provider JSON file in data/providers/<provider-id>.json.
`);
}

if (command === "list") {
  const { providers, errors } = loadAndValidateAll();
  if (errors.length > 0) {
    console.error("Validation errors found:", errors);
    process.exit(1);
  }
  const rows = providers.map((p) => ({
    id: p.id,
    status: p.ukResidencyStatus,
    models: p.models.length,
    confirmed: p.models.filter((m) => m.ukInference === "confirmed").length,
    lastVerified: p.lastVerified
  }));
  console.table(rows);
} else if (command === "verify") {
  if (!arg1) {
    console.error("Please supply a provider ID, e.g. `npm run manage -- verify aws-bedrock`");
    process.exit(1);
  }
  const filePath = path.join(PROVIDERS_DIR, `${arg1}.json`);
  if (!fs.existsSync(filePath)) {
    console.error(`Provider file not found: ${filePath}`);
    process.exit(1);
  }
  const data = JSON.parse(fs.readFileSync(filePath, "utf8"));
  data.lastVerified = TODAY;
  if (rest.includes("--all-models")) {
    for (const m of data.models) {
      m.lastVerified = TODAY;
    }
  }
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + "\n", "utf8");
  console.log(`Updated lastVerified to ${TODAY} for ${arg1}${rest.includes("--all-models") ? " (including all models)" : ""}.`);
} else if (command === "add-provider") {
  if (!arg1 || !/^[a-z0-9-]+$/.test(arg1)) {
    console.error("Provide a lowercase slug ID (e.g. `npm run manage -- add-provider my-uk-cloud`).");
    process.exit(1);
  }
  const filePath = path.join(PROVIDERS_DIR, `${arg1}.json`);
  if (fs.existsSync(filePath)) {
    console.error(`File already exists: ${filePath}`);
    process.exit(1);
  }
  const template = {
    id: arg1,
    name: "New Provider Name",
    vendor: "Vendor Ltd",
    category: "uk-sovereign",
    ukResidencyStatus: "uk-regional-inference",
    summary: "Short summary of UK data residency and inference capabilities.",
    jurisdiction: "United Kingdom",
    regions: [
      {
        code: "uk-london",
        location: "London, UK",
        endpoint: "https://api.example.co.uk/v1",
        status: "active"
      }
    ],
    residencyGuarantee: {
      dataAtRestInUk: true,
      inferenceInUk: true,
      zeroDataRetention: "default",
      notes: "Document contractual data residency and retention guarantees here."
    },
    gotchas: [
      "Add any compliance traps or regional endpoint requirements here."
    ],
    pricingNote: "Standard token pricing.",
    automation: {
      fetcher: "docs-monitor",
      commandHint: "Verify official documentation page",
      notes: "Monitored automatically by scripts/check-sources.mjs."
    },
    sources: [
      {
        label: "Official Regional Availability Docs",
        url: "https://example.co.uk/docs/regions",
        type: "model-matrix",
        monitor: true,
        watchKeywords: ["UK", "London"]
      }
    ],
    models: [
      {
        id: "example-model-id",
        name: "Example Model",
        family: "Open-Weight",
        modalities: ["chat"],
        billingModel: "payg",
        ukInference: "confirmed",
        deploymentType: "Pay-as-you-go UK regional endpoint",
        regions: ["uk-london"],
        status: "available",
        notes: "Manually verified PAYG model.",
        source: "manual",
        lastVerified: TODAY
      }
    ],
    lastVerified: TODAY,
    verifiedBy: "Manual entry"
  };
  fs.writeFileSync(filePath, JSON.stringify(template, null, 2) + "\n", "utf8");
  console.log(`Created ${filePath}. Edit it and run \`npm run validate && npm run build\`.`);
} else {
  printHelp();
}
