# UK Inference Status

A static, GitHub Pages-ready status tracker of AI inference providers and foundation models where **both data at rest and model inference processing stay inside the United Kingdom**.

Zero third-party runtime dependencies — powered by clean JSON data files, Node.js ESM update/validation scripts, and automated GitHub Actions workflows.

## What's Included

- **10 researched provider profiles** in `data/providers/*.json` (strictly **pay-as-you-go UK inference only** — excludes Provisioned Throughput / Dedicated Clusters and omits non-UK models from model tables):
  - **Pinned Hyperscalers:** Amazon Bedrock (`eu-west-2`), Google Cloud Vertex AI (`europe-west2`), Microsoft Azure AI Foundry (`uksouth`)
  - **Other UK PAYG Providers:** Oracle OCI Generative AI (`uk-london-1`), IBM watsonx.ai (`eu-gb`), Nscale (UK serverless PAYG)
  - **Compliance Traps / Warnings (0 UK PAYG models):** OpenAI Direct API (storage-at-rest only), Anthropic Direct API (`us`/`global` only), Databricks Mosaic AI (UK PAYG uses EU Geo routing; UK-only requires PTU), Cloudflare Workers AI (Regional Services incompatible)
- **Interactive static website** (`src/` -> `dist/`):
  - Provider directory with UK regions, endpoints, residency facts, and compliance gotchas
  - Cross-provider Model Matrix with search, family, modality, and **"Strict UK inference only"** filters
  - Official Sources & UK Residency Guide tab
  - Public JSON API feed at `/api/uk-inference.json`
- **Automated + Manual update pipeline** (`scripts/`):
  - `npm run check-sources` — monitors official provider documentation URLs for content changes and writes `data/snapshots/change-report.md`
  - `npm run sync-live` — queries live model catalogs (IBM watsonx `eu-gb` public JSON API, plus AWS CLI / Azure CLI when authenticated) without overwriting manual entries
  - `npm run manage` — CLI helpers to list providers, bump verification dates, or scaffold a new provider JSON file
  - `npm run validate` & `npm run build` — schema validation and static site compilation

## Quick Start

Requires **Node.js 20+** (no `npm install` required).

```bash
# 1. Validate all provider JSON files
npm run validate

# 2. Build static site into dist/
npm run build

# 3. Preview locally at http://127.0.0.1:4173
npm run dev
```

## Keeping Data Up to Date (Scripts + Manual Editing)

### Automated checks
```bash
# Check all official provider docs for content hash changes & broken links
npm run check-sources

# Query live provider catalogs (dry-run report to data/snapshots/live-sync-report.json)
npm run sync-live

# Apply script-discovered models into provider JSONs (never overwrites `source: "manual"` entries)
npm run sync-live -- --apply

# Run source checks + validation + rebuild in one step
npm run update
```

### Manual editing
Each provider lives in its own readable JSON file under `data/providers/<provider-id>.json` (validated against `data/schema/provider.schema.json`). You can also control which key providers stay pinned at the top of the page (and their order) via `"pinnedProviders"` in `data/site-config.json` (currently `aws-bedrock`, `gcp-vertex-ai`, `azure-ai-foundry`).

```bash
# View a table of all providers & verification dates
npm run manage -- list

# Mark a provider as manually verified today
npm run manage -- verify aws-bedrock --all-models

# Scaffold a brand-new provider JSON file
npm run manage -- add-provider new-uk-provider
```

Any model with `"source": "manual"` is protected from automated overwrite by `sync-live.mjs`, so your hand-curated compliance notes and caveats stay intact.

## Publishing to GitHub Pages

1. Initialize git and push this repository to GitHub (on the `main` branch).
2. *(Optional)* Set `"repoUrl": "https://github.com/<your-user>/<your-repo>"` in `data/site-config.json` to enable direct **"Edit JSON ↗"** links on every provider card.
3. In your GitHub repository, go to **Settings -> Pages** and set **Source** to **GitHub Actions**.
4. Push to `main` (or manually trigger **Deploy UK Inference Status to GitHub Pages** in the Actions tab).
5. The **Weekly UK Provider Source Check & Auto-PR** workflow runs every Monday at 08:00 UTC. It parses live UK PAYG model tables, validates and builds the site, and automatically opens (or updates) a Pull Request whenever UK PAYG models or manual-review docs change. Enable **Settings -> Actions -> General -> Workflow permissions -> Allow GitHub Actions to create and approve pull requests** in your repo so the bot can open PRs.
