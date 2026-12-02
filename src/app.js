const ICONS = {
  check: `<svg class="status-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.75" aria-hidden="true"><path d="M3.25 8.5 6.5 11.75 12.75 4.75"/></svg>`,
  shield: `<svg class="status-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M8 2 13 4v4c0 3-2.2 5-5 6-2.8-1-5-3-5-6V4l5-2Z"/><path d="M5.75 8.25 7.25 9.75 10.25 6.5"/></svg>`,
  alert: `<svg class="status-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M8 2.25 14 13H2L8 2.25Z"/><path d="M8 6.25v3.25"/><circle cx="8" cy="11.4" r="0.6" fill="currentColor" stroke="none"/></svg>`,
  cross: `<svg class="status-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M4.25 4.25 11.75 11.75M11.75 4.25 4.25 11.75"/></svg>`
};

const STATUS_META = {
  "uk-sovereign": {
    label: "UK sovereign",
    statusClass: "status-sovereign",
    icon: ICONS.shield,
    order: 1
  },
  "uk-regional-inference": {
    label: "UK regional inference",
    statusClass: "status-regional",
    icon: ICONS.check,
    order: 2
  },
  "storage-only-caveat": {
    label: "Storage only (not UK inference)",
    statusClass: "status-danger",
    icon: ICONS.alert,
    order: 3
  },
  "no-uk-inference": {
    label: "No UK inference",
    statusClass: "status-danger",
    icon: ICONS.cross,
    order: 4
  }
};

const MODEL_UK_META = {
  confirmed: { label: "UK confirmed", statusClass: "status-sovereign", icon: ICONS.check },
  caveat: { label: "Check config", statusClass: "status-caveat", icon: ICONS.alert },
  "not-uk": { label: "Not UK processing", statusClass: "status-danger", icon: ICONS.cross }
};

const state = {
  data: null,
  activeView: "providers",
  search: "",
  status: "all",
  family: "all",
  modality: "all",
  strictUkOnly: false
};

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatDate(iso) {
  if (!iso) return "Pending";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-GB", {
    year: "numeric",
    month: "short",
    day: "numeric"
  });
}

function formatDateTime(iso) {
  if (!iso) return "Not yet run";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-GB", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short"
  });
}

function daysSince(dateStr) {
  if (!dateStr) return 999;
  const diffMs = Date.now() - new Date(dateStr).getTime();
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}

function readUrlState() {
  const params = new URLSearchParams(window.location.search);
  const view = params.get("view");
  if (view === "providers" || view === "models" || view === "sources") {
    state.activeView = view;
  }
  state.search = params.get("q") || "";
  state.status = params.get("status") || "all";
  state.family = params.get("family") || "all";
  state.modality = params.get("modality") || "all";
  state.strictUkOnly = params.get("strict") === "1";
}

function syncUrlState() {
  const params = new URLSearchParams();
  if (state.activeView !== "providers") params.set("view", state.activeView);
  if (state.search.trim()) params.set("q", state.search.trim());
  if (state.status !== "all") params.set("status", state.status);
  if (state.family !== "all") params.set("family", state.family);
  if (state.modality !== "all") params.set("modality", state.modality);
  if (state.strictUkOnly) params.set("strict", "1");
  const qs = params.toString();
  const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
  window.history.replaceState(null, "", nextUrl);
}

function applyControlsFromState() {
  document.getElementById("search-input").value = state.search;
  document.getElementById("status-filter").value = state.status;
  document.getElementById("family-filter").value = state.family;
  document.getElementById("modality-filter").value = state.modality;
  document.getElementById("strict-uk-toggle").checked = state.strictUkOnly;

  document.querySelectorAll(".tab").forEach((b) => {
    const active = b.dataset.view === state.activeView;
    b.classList.toggle("active", active);
    b.setAttribute("aria-selected", String(active));
  });
}

/**
 * Cobalt signature: generated 8x16 ASCII regional routing field showing UK endpoints
 * flowing on the right side of the intro band (static under reduced motion).
 */
function drawCobaltField() {
  const canvas = document.getElementById("uk-field-canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.max(1, Math.floor(rect.width * dpr));
  canvas.height = Math.max(1, Math.floor(rect.height * dpr));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const styles = getComputedStyle(document.documentElement);
  const g1 = styles.getPropertyValue("--color-glyph-1").trim();
  const g2 = styles.getPropertyValue("--color-glyph-2").trim();
  const g3 = styles.getPropertyValue("--color-glyph-3").trim();
  const accent = styles.getPropertyValue("--color-accent").trim();
  const isDark = document.documentElement.dataset.theme === "dark";

  ctx.clearRect(0, 0, rect.width, rect.height);
  ctx.font = '11px "JetBrains Mono", ui-monospace, monospace';
  ctx.textBaseline = "top";

  const cellW = 8;
  const cellH = 16;
  const cols = Math.floor(rect.width / cellW);
  const rows = Math.floor(rect.height / cellH);
  const ramp = [".", ":", "-", "=", "+", "*", "#"];
  const startCol = Math.floor(cols * 0.44);

  for (let r = 1; r < rows - 1; r += 1) {
    for (let c = startCol; c < cols - 1; c += 1) {
      const nx = (c - startCol) / Math.max(1, cols - startCol);
      const wave = Math.sin(r * 0.55 + nx * 6.2) * Math.cos(r * 0.28 - nx * 3.1);
      if (wave < 0.12) continue;

      const idx = Math.min(ramp.length - 1, Math.floor(((wave - 0.12) / 0.88) * ramp.length));
      ctx.fillStyle = isDark
        ? idx > 4 ? accent : g3
        : idx > 5 ? g3 : idx > 3 ? g2 : g1;
      ctx.fillText(ramp[idx], c * cellW, r * cellH);
    }
  }

  // Real UK region labels positioned cleanly in the field
  const labels = [
    { row: 2, colFrac: 0.58, text: "eu-west-2 (London)" },
    { row: 5, colFrac: 0.72, text: "europe-west2 (London)" },
    { row: 8, colFrac: 0.62, text: "uksouth (Regional Standard)" },
    { row: 11, colFrac: 0.76, text: "uk-sovereign (UK HQ)" }
  ];

  ctx.fillStyle = accent;
  for (const item of labels) {
    if (item.row < rows - 2 && rect.width > 820) {
      ctx.fillText(item.text, Math.floor(cols * item.colFrac) * cellW, item.row * cellH);
    }
  }
}

function initTheme() {
  const saved = localStorage.getItem("uk-inference-theme");
  const theme = saved === "dark" ? "dark" : "light";
  document.documentElement.dataset.theme = theme;
  updateThemeButton(theme);

  document.getElementById("theme-toggle").addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    localStorage.setItem("uk-inference-theme", next);
    updateThemeButton(next);
    drawCobaltField();
  });
}

function updateThemeButton(theme) {
  const btn = document.getElementById("theme-toggle");
  btn.textContent = theme === "dark" ? "Light mode" : "Dark mode";
}

function matchesSearch(haystack, query) {
  if (!query) return true;
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const target = haystack.toLowerCase();
  return terms.every((t) => target.includes(t));
}

function filterModel(model, provider) {
  if (state.strictUkOnly && model.ukInference !== "confirmed") return false;
  if (state.family !== "all" && model.family !== state.family) return false;
  if (state.modality !== "all" && !(model.modalities || []).includes(state.modality)) return false;

  if (state.search) {
    const blob = [
      provider.name,
      provider.vendor,
      provider.id,
      model.name,
      model.id,
      model.family,
      model.deploymentType,
      model.notes,
      ...(model.regions || []),
      ...(model.modalities || [])
    ].join(" ");
    if (!matchesSearch(blob, state.search)) return false;
  }
  return true;
}

function filterProvider(provider) {
  if (state.strictUkOnly) {
    const isUkProvider =
      provider.ukResidencyStatus === "uk-sovereign" ||
      provider.ukResidencyStatus === "uk-regional-inference";
    if (!isUkProvider) return false;
  }

  if (state.status === "uk-any") {
    if (
      provider.ukResidencyStatus !== "uk-sovereign" &&
      provider.ukResidencyStatus !== "uk-regional-inference"
    ) {
      return false;
    }
  } else if (state.status === "warnings") {
    if (
      provider.ukResidencyStatus !== "storage-only-caveat" &&
      provider.ukResidencyStatus !== "no-uk-inference"
    ) {
      return false;
    }
  } else if (state.status !== "all" && provider.ukResidencyStatus !== state.status) {
    return false;
  }

  const matchingModels = provider.models.filter((m) => filterModel(m, provider));
  const hasModelFilters = state.family !== "all" || state.modality !== "all" || state.strictUkOnly;

  if (hasModelFilters && matchingModels.length === 0) {
    return false;
  }

  if (state.search) {
    const providerBlob = [
      provider.name,
      provider.vendor,
      provider.summary,
      provider.jurisdiction,
      provider.ukResidencyStatus,
      ...(provider.regions || []).map((r) => `${r.code} ${r.location} ${r.endpoint || ""}`),
      ...(provider.gotchas || [])
    ].join(" ");
    if (!matchesSearch(providerBlob, state.search) && matchingModels.length === 0) {
      return false;
    }
  }

  return true;
}

function getPinIndex(providerId) {
  const pinned = state.data?.config?.pinnedProviders || [];
  return pinned.indexOf(providerId);
}

function isPinnedProvider(providerId) {
  return getPinIndex(providerId) !== -1;
}

function compareProviders(a, b) {
  const aPin = getPinIndex(a.id);
  const bPin = getPinIndex(b.id);
  if (aPin !== -1 && bPin !== -1) return aPin - bPin;
  if (aPin !== -1) return -1;
  if (bPin !== -1) return 1;
  const statusDiff =
    (STATUS_META[a.ukResidencyStatus]?.order || 9) -
    (STATUS_META[b.ukResidencyStatus]?.order || 9);
  if (statusDiff !== 0) return statusDiff;
  return a.name.localeCompare(b.name);
}

function renderSummary(data) {
  const { config, providers, meta, sourceStatus } = data;
  document.getElementById("site-title").textContent = config.title;
  document.getElementById("site-tagline").textContent = config.tagline;
  document.getElementById("site-disclaimer").textContent = config.disclaimer;

  if (config.repoUrl) {
    const repoLink = document.getElementById("repo-link");
    repoLink.href = config.repoUrl;
    repoLink.hidden = false;
  }

  const feedUrl = new URL("./api/uk-inference.json", window.location.href).href;
  document.getElementById("quick-cmd").textContent = `curl -s ${feedUrl}`;

  document.getElementById("meta-built-at").textContent = formatDateTime(meta.builtAt);
  document.getElementById("meta-verified-at").textContent = formatDate(meta.latestVerified);
  document.getElementById("meta-checked-at").textContent = formatDateTime(sourceStatus?.lastRun);

  const age = daysSince(meta.latestVerified);
  const staleLimit = config.staleAfterDays || 45;
  const pill = document.getElementById("freshness-pill");
  if (age <= staleLimit) {
    pill.textContent = age <= 0 ? "Verified today" : `Verified ${age} days ago`;
    pill.classList.remove("stale");
  } else {
    pill.textContent = `Review due (${age} days)`;
    pill.classList.add("stale");
  }

  const ukProviders = providers.filter(
    (p) =>
      p.ukResidencyStatus === "uk-sovereign" ||
      p.ukResidencyStatus === "uk-regional-inference"
  );
  const sovereignCount = providers.filter((p) => p.ukResidencyStatus === "uk-sovereign").length;
  const warningProviders = providers.filter(
    (p) =>
      p.ukResidencyStatus === "storage-only-caveat" ||
      p.ukResidencyStatus === "no-uk-inference"
  );

  const allModels = providers.flatMap((p) => p.models);
  const confirmedModels = allModels.filter((m) => m.ukInference === "confirmed");
  const allSources = providers.flatMap((p) => p.sources);
  const changedSources = Object.values(sourceStatus?.results || {}).filter((r) => r.changed).length;

  document.getElementById("kpi-uk-providers").textContent = ukProviders.length;
  document.getElementById("kpi-sovereign-sub").textContent =
    `${sovereignCount} UK sovereign, ${ukProviders.length - sovereignCount} regional cloud`;
  document.getElementById("kpi-uk-models").textContent = confirmedModels.length;
  document.getElementById("kpi-total-models-sub").textContent = `Of ${allModels.length} tracked model entries`;
  document.getElementById("kpi-warning-providers").textContent = warningProviders.length;
  document.getElementById("kpi-sources").textContent = allSources.length;
  document.getElementById("kpi-changed-sources").textContent =
    changedSources > 0
      ? `${changedSources} source(s) changed since baseline`
      : "Official docs and live APIs";

  const families = [...new Set(allModels.map((m) => m.family))].sort();
  const familySelect = document.getElementById("family-filter");
  familySelect.innerHTML =
    `<option value="all">All families</option>` +
    families.map((f) => `<option value="${escapeHtml(f)}">${escapeHtml(f)}</option>`).join("");
  if (families.includes(state.family)) {
    familySelect.value = state.family;
  } else {
    state.family = "all";
  }
}

function renderProvidersView() {
  const container = document.getElementById("view-providers");
  const { providers, config, sourceStatus } = state.data;
  const filtered = providers.filter(filterProvider).sort(compareProviders);

  document.getElementById("tab-count-providers").textContent = filtered.length;

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="empty-panel cut">
        <p>No providers match the active filters. Clear the search query or turn off strict UK filtering to see all tracked providers.</p>
        <button type="button" class="key key-sm" data-action="clear-filters">Reset filters</button>
      </div>`;
    return;
  }

  const pinnedList = filtered.filter((p) => isPinnedProvider(p.id));
  const otherList = filtered.filter((p) => !isPinnedProvider(p.id));

  let html = "";
  if (pinnedList.length > 0 && otherList.length > 0) {
    html += `
      <div class="group-heading">
        <h2>Pinned key providers</h2>
        <span class="group-count">${pinnedList.length} pinned</span>
      </div>
      <div class="provider-list">${pinnedList.map((p) => renderProviderPanel(p, config, sourceStatus, true)).join("")}</div>
      <div class="group-heading">
        <h2>Other tracked providers and compliance warnings</h2>
        <span class="group-count">${otherList.length} providers</span>
      </div>
      <div class="provider-list">${otherList.map((p) => renderProviderPanel(p, config, sourceStatus, false)).join("")}</div>`;
  } else {
    html = `<div class="provider-list">${filtered
      .map((p) => renderProviderPanel(p, config, sourceStatus, isPinnedProvider(p.id)))
      .join("")}</div>`;
  }

  container.innerHTML = html;
}

function renderProviderPanel(p, config, sourceStatus, pinned = false) {
  const statusInfo = STATUS_META[p.ukResidencyStatus] || {
    label: p.ukResidencyStatus,
    statusClass: "status-regional",
    icon: ICONS.check
  };
  const visibleModels = p.models.filter((m) => filterModel(m, p));
  const modelsToShow = visibleModels.length > 0 ? visibleModels : p.models;

  const editUrl = config.repoUrl
    ? `${config.repoUrl.replace(/\/$/, "")}/edit/${config.defaultBranch || "main"}/data/providers/${p.id}.json`
    : null;

  const primaryEndpoint = p.regions?.[0]?.endpoint || "";

  const graphiteRegionsHtml = pinned
    ? `<div class="graphite-strip">
        <div class="graphite-regions">
          ${(p.regions || [])
            .map(
              (r) => `
              <span>
                <span class="graphite-code">${escapeHtml(r.code)}</span>
                <span class="graphite-loc"> (${escapeHtml(r.location)})</span>
                ${r.endpoint ? ` <span class="graphite-url">${escapeHtml(r.endpoint)}</span>` : ""}
              </span>`
            )
            .join("")}
        </div>
        ${primaryEndpoint ? `<button type="button" class="key key-xs key-graphite" data-copy="${escapeHtml(primaryEndpoint)}">Copy endpoint</button>` : ""}
      </div>`
    : "";

  const regionsHtml = !pinned
    ? `<div class="region-list">
        ${(p.regions || [])
          .map(
            (r) => `
            <div class="region-row">
              <span class="region-code">${escapeHtml(r.code)}</span>
              <span class="region-loc">${escapeHtml(r.location)}</span>
              ${r.endpoint ? `<span class="region-endpoint">${escapeHtml(r.endpoint)}</span>` : ""}
            </div>`
          )
          .join("")}
      </div>`
    : "";

  const gotchasHtml =
    p.gotchas && p.gotchas.length
      ? `<div class="gotchas-well">
          <div class="gotchas-head">${ICONS.alert}<span>Compliance traps and regional requirements</span></div>
          <ul>${p.gotchas.map((g) => `<li>${escapeHtml(g)}</li>`).join("")}</ul>
        </div>`
      : "";

  const modelRows = modelsToShow
    .map((m, idx) => {
      const mStatus = MODEL_UK_META[m.ukInference] || {
        label: m.ukInference,
        statusClass: "status-caveat",
        icon: ICONS.alert
      };
      const highlight = idx === 0 && m.ukInference === "confirmed" ? "row-highlight" : "";
      return `
        <tr class="${highlight}">
          <td>
            <span class="model-name">${escapeHtml(m.name)}</span>
            <span class="model-id">${escapeHtml(m.id)}</span>
          </td>
          <td>${escapeHtml(m.family)}</td>
          <td>
            <span class="status-line ${mStatus.statusClass}">
              ${mStatus.icon}
              <span>${escapeHtml(mStatus.label)}</span>
            </span>
          </td>
          <td>${escapeHtml(m.deploymentType)}</td>
          <td><span class="modality-text">${escapeHtml((m.modalities || []).join(", "))}</span></td>
          <td class="note-cell">${escapeHtml(m.notes || "None")}</td>
        </tr>`;
    })
    .join("");

  const sourcesHtml = (p.sources || [])
    .map((s) => {
      const snap = sourceStatus?.results?.[s.url];
      const changedSuffix = snap?.changed ? " (changed)" : "";
      return `<a class="source-link" href="${escapeHtml(s.url)}" target="_blank" rel="noopener">${escapeHtml(s.label)}${changedSuffix}</a>`;
    })
    .join("");

  const zdrLabels = {
    default: "Default (no training)",
    configurable: "Configurable opt-out",
    "enterprise-only": "Enterprise agreement",
    "not-guaranteed": "Not guaranteed",
    unknown: "Verify in DPA"
  };

  return `
    <article class="provider-panel cut${pinned ? " is-pinned" : ""}">
      <header class="provider-head">
        <div>
          <h3>${escapeHtml(p.name)}</h3>
          <div class="provider-sub">${escapeHtml(p.vendor)} (${escapeHtml(p.jurisdiction)})</div>
        </div>
        <div class="head-meta">
          ${pinned ? `<span class="pinned-label">Pinned key provider</span>` : ""}
          <span class="status-line ${statusInfo.statusClass}">
            ${statusInfo.icon}
            <span>${escapeHtml(statusInfo.label)}</span>
          </span>
        </div>
      </header>

      ${graphiteRegionsHtml}

      <div class="provider-body">
        <p class="provider-summary">${escapeHtml(p.summary)}</p>

        <dl class="spec-rail">
          <div class="spec-item">
            <dt>Data at rest in UK</dt>
            <dd class="${p.residencyGuarantee.dataAtRestInUk ? "spec-yes" : "spec-no"}">
              ${p.residencyGuarantee.dataAtRestInUk ? "Yes, UK region" : "No"}
            </dd>
          </div>
          <div class="spec-item">
            <dt>Inference processing in UK</dt>
            <dd class="${p.residencyGuarantee.inferenceInUk ? "spec-yes" : "spec-no"}">
              ${p.residencyGuarantee.inferenceInUk ? "Yes, regional endpoint" : "No"}
            </dd>
          </div>
          <div class="spec-item">
            <dt>Zero data retention</dt>
            <dd>${escapeHtml(zdrLabels[p.residencyGuarantee.zeroDataRetention] || p.residencyGuarantee.zeroDataRetention)}</dd>
          </div>
          <div class="spec-item">
            <dt>Update fetcher</dt>
            <dd class="mono-val">${escapeHtml(p.automation?.fetcher || "docs-monitor")}</dd>
          </div>
        </dl>

        ${regionsHtml}
        ${gotchasHtml}

        ${
          modelsToShow.length > 0
            ? `<div class="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Model</th>
                      <th>Family</th>
                      <th>UK inference</th>
                      <th>Required deployment or endpoint</th>
                      <th>Modalities</th>
                      <th>Notes</th>
                    </tr>
                  </thead>
                  <tbody>${modelRows}</tbody>
                </table>
              </div>`
            : `<p class="provider-summary">No pay-as-you-go UK-resident models are currently listed for this provider. See the compliance traps above.</p>`
        }

        <footer class="provider-foot">
          <div class="source-list">${sourcesHtml}</div>
          <div class="verified-stamp">
            <span>Verified ${formatDate(p.lastVerified)}</span>
            ${editUrl ? `<a class="source-link" href="${escapeHtml(editUrl)}" target="_blank" rel="noopener">Edit JSON</a>` : ""}
          </div>
        </footer>
      </div>
    </article>`;
}

function renderModelsView() {
  const container = document.getElementById("view-models");
  const { providers } = state.data;

  const rows = [];
  for (const p of providers) {
    if (!filterProvider(p)) continue;
    for (const m of p.models) {
      if (!filterModel(m, p)) continue;
      rows.push({ provider: p, model: m });
    }
  }

  rows.sort((a, b) => {
    const order = { confirmed: 1, caveat: 2, "not-uk": 3 };
    const diff = (order[a.model.ukInference] || 9) - (order[b.model.ukInference] || 9);
    if (diff !== 0) return diff;
    const providerDiff = compareProviders(a.provider, b.provider);
    if (providerDiff !== 0) return providerDiff;
    return a.model.name.localeCompare(b.model.name);
  });

  document.getElementById("tab-count-models").textContent = rows.length;

  if (rows.length === 0) {
    container.innerHTML = `
      <div class="empty-panel cut">
        <p>No models match the active filters. Reset the filters to view the full matrix.</p>
        <button type="button" class="key key-sm" data-action="clear-filters">Reset filters</button>
      </div>`;
    return;
  }

  container.innerHTML = `
    <div class="matrix-panel cut">
      <div class="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Model</th>
              <th>Family</th>
              <th>Provider</th>
              <th>UK processing</th>
              <th>UK regions</th>
              <th>Required deployment or endpoint</th>
              <th>Modalities</th>
              <th>Verified</th>
            </tr>
          </thead>
          <tbody>
            ${rows
              .map(({ provider, model }) => {
                const mStatus = MODEL_UK_META[model.ukInference] || {
                  label: model.ukInference,
                  statusClass: "status-caveat",
                  icon: ICONS.alert
                };
                const pinned = isPinnedProvider(provider.id);
                return `
                  <tr>
                    <td>
                      <span class="model-name">${escapeHtml(model.name)}</span>
                      <span class="model-id">${escapeHtml(model.id)}</span>
                    </td>
                    <td>${escapeHtml(model.family)}</td>
                    <td>
                      <strong>${escapeHtml(provider.name)}</strong>
                      ${pinned ? `<div class="status-regional" style="font-size:var(--text-xs);">Pinned key provider</div>` : ""}
                    </td>
                    <td>
                      <span class="status-line ${mStatus.statusClass}">
                        ${mStatus.icon}
                        <span>${escapeHtml(mStatus.label)}</span>
                      </span>
                    </td>
                    <td><span class="mono-val">${escapeHtml((model.regions || []).join(", "))}</span></td>
                    <td>${escapeHtml(model.deploymentType)}</td>
                    <td><span class="modality-text">${escapeHtml((model.modalities || []).join(", "))}</span></td>
                    <td>${formatDate(model.lastVerified)}</td>
                  </tr>`;
              })
              .join("")}
          </tbody>
        </table>
      </div>
    </div>`;
}

function renderSourcesView() {
  const container = document.getElementById("view-sources");
  const { providers, sourceStatus } = state.data;
  const allSources = providers.flatMap((p) =>
    p.sources.map((s) => ({
      provider: p,
      source: s,
      snapshot: sourceStatus?.results?.[s.url] || null
    }))
  );

  document.getElementById("tab-count-sources").textContent = allSources.length;

  container.innerHTML = `
    <div class="guide-grid">
      <article class="guide-panel cut">
        <h3>Storage at rest vs. UK inference processing</h3>
        <p>Several providers market UK data residency when they store files, logs, or batches in the UK while executing GPU inference in the US or EU. This registry separates storage at rest from in-region inference.</p>
      </article>
      <article class="guide-panel cut">
        <h3>Post-Brexit UK vs. EU multi-region routing</h3>
        <p>AWS Bedrock <code>eu.*</code> profiles, Azure EU Data Zone, and Google Cloud <code>eu</code> multi-region endpoints route inside EU member states outside the UK. Pin single UK regions: <code>eu-west-2</code>, <code>uksouth</code>, <code>europe-west2</code>, <code>uk-london-1</code>, or <code>eu-gb</code>.</p>
      </article>
      <article class="guide-panel cut">
        <h3>Pay-as-you-go UK inference only</h3>
        <p>This registry includes only pay-as-you-go (On-Demand / Standard Regional) models that execute inside the UK. Models requiring provisioned throughput (PTUs) or dedicated GPU clusters, as well as global-only models, are excluded from the model tables and noted under provider traps.</p>
      </article>
      <article class="guide-panel cut">
        <h3>Automated parsing plus manual editing</h3>
        <p>Each provider lives in <code>data/providers/&lt;id&gt;.json</code>. Run <code>npm run sync-live</code> to parse live tables from Google Cloud, Microsoft Learn, IBM watsonx, and AWS without overwriting entries marked <code>manual</code>, and <code>npm run check-sources</code> to verify all URLs.</p>
      </article>
    </div>

    <div class="matrix-panel cut">
      <div class="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Provider</th>
              <th>Official source</th>
              <th>Type</th>
              <th>Fetcher or CLI command</th>
              <th>Last check</th>
            </tr>
          </thead>
          <tbody>
            ${allSources
              .map(({ provider, source, snapshot }) => {
                let checkHtml = `<span class="modality-text">Pending check</span>`;
                if (snapshot) {
                  if (snapshot.error) {
                    checkHtml = `<span class="status-line status-danger">${ICONS.alert}<span>Error (${escapeHtml(snapshot.status || "net")})</span></span>`;
                  } else if (snapshot.changed) {
                    checkHtml = `<span class="status-line status-caveat">${ICONS.alert}<span>Changed, review due</span></span>`;
                  } else {
                    checkHtml = `<span class="status-line status-sovereign">${ICONS.check}<span>OK (${escapeHtml(snapshot.status)})</span></span>`;
                  }
                }
                return `
                  <tr>
                    <td><strong>${escapeHtml(provider.name)}</strong></td>
                    <td><a class="source-link" href="${escapeHtml(source.url)}" target="_blank" rel="noopener">${escapeHtml(source.label)}</a></td>
                    <td>${escapeHtml(source.type)}</td>
                    <td><span class="mono-val">${escapeHtml(provider.automation?.commandHint || "Docs monitor")}</span></td>
                    <td>${checkHtml}</td>
                  </tr>`;
              })
              .join("")}
          </tbody>
        </table>
      </div>
    </div>`;
}

function renderAll() {
  renderProvidersView();
  renderModelsView();
  renderSourcesView();

  document.getElementById("view-providers").hidden = state.activeView !== "providers";
  document.getElementById("view-models").hidden = state.activeView !== "models";
  document.getElementById("view-sources").hidden = state.activeView !== "sources";
  document.getElementById("filter-bar").hidden = state.activeView === "sources";
  syncUrlState();
}

function resetFilters() {
  state.search = "";
  state.status = "all";
  state.family = "all";
  state.modality = "all";
  state.strictUkOnly = false;
  applyControlsFromState();
  renderAll();
}

async function copyText(text, button) {
  if (!navigator.clipboard) return;
  try {
    await navigator.clipboard.writeText(text);
    const original = button.textContent;
    button.textContent = "Copied";
    setTimeout(() => {
      button.textContent = original;
    }, 1200);
  } catch {
    // Ignore clipboard rejection in restricted contexts
  }
}

function wireEvents() {
  document.querySelectorAll(".tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.activeView = btn.dataset.view;
      applyControlsFromState();
      renderAll();
    });
  });

  document.getElementById("search-input").addEventListener("input", (e) => {
    state.search = e.target.value;
    renderAll();
  });

  document.getElementById("status-filter").addEventListener("change", (e) => {
    state.status = e.target.value;
    renderAll();
  });

  document.getElementById("family-filter").addEventListener("change", (e) => {
    state.family = e.target.value;
    renderAll();
  });

  document.getElementById("modality-filter").addEventListener("change", (e) => {
    state.modality = e.target.value;
    renderAll();
  });

  document.getElementById("strict-uk-toggle").addEventListener("change", (e) => {
    state.strictUkOnly = e.target.checked;
    renderAll();
  });

  document.getElementById("reset-filters").addEventListener("click", resetFilters);

  document.getElementById("copy-cmd-btn").addEventListener("click", (e) => {
    const cmd = document.getElementById("quick-cmd").textContent;
    copyText(cmd, e.currentTarget);
  });

  document.addEventListener("click", (e) => {
    const clearBtn = e.target.closest("[data-action='clear-filters']");
    if (clearBtn) {
      resetFilters();
      return;
    }
    const copyBtn = e.target.closest("[data-copy]");
    if (copyBtn) {
      copyText(copyBtn.dataset.copy, copyBtn);
    }
  });

  // Press "/" anywhere outside inputs to focus search
  document.addEventListener("keydown", (e) => {
    if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = document.activeElement?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    const input = document.getElementById("search-input");
    if (input && !document.getElementById("filter-bar").hidden) {
      e.preventDefault();
      input.focus();
    }
  });

  window.addEventListener("resize", () => {
    drawCobaltField();
  });
}

async function boot() {
  initTheme();
  readUrlState();
  wireEvents();
  drawCobaltField();

  try {
    const res = await fetch("./api/uk-inference.json", { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    state.data = await res.json();
    renderSummary(state.data);
    applyControlsFromState();
    renderAll();
    drawCobaltField();
  } catch (err) {
    document.getElementById("view-providers").innerHTML = `
      <div class="empty-panel cut">
        <p>Could not load <code>./api/uk-inference.json</code>. Run <code>npm run build</code> and serve <code>dist/</code> over HTTP with <code>npm run dev</code>.</p>
      </div>`;
    console.error(err);
  }
}

boot();
