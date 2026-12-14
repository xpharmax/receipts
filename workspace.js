const select = (selector) => document.querySelector(selector);
const formats = { brag: "Brag doc", review: "Self-review", raise: "Raise pitch" };
const CATEGORIES = ["leadership", "teamwork", "technical", "learning", "impact"];
const CATEGORY_LABELS = {
  leadership: "Leadership", teamwork: "Teamwork", technical: "Technical",
  learning: "Learning", impact: "Business impact",
};
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const state = {
  entries: [], sampleEntries: [], sample: false,
  loading: true, loadError: "",
  filter: "", query: "",
  adding: false, removing: false, removeTarget: null,
  editing: null, savingEdit: false,
  justAdded: null, justEdited: null,
  tlMonth: "", tlFilter: "", tlQuery: "",
  drafting: false, draftPeriod: "all", draftFrom: "", draftTo: "",
  pickMode: false, picked: new Set(),
  draftText: "", draftSources: [], editingDraft: false, draftKind: "",
};

function monthKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function localDate(date) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
}

function entryMatches(entry, category, query) {
  if (category && entry.category !== category && !entry.tags.includes(category)) return false;
  if (!query) return true;
  const haystack = [entry.title, entry.body, entry.context, entry.outcome, entry.tags.join(" "), CATEGORY_LABELS[entry.category]]
    .filter(Boolean).join(" ").toLowerCase();
  return haystack.includes(query);
}

function activeEntries() {
  return state.sample ? state.sampleEntries : state.entries;
}

async function api(path, { method = "GET", body, headers = {} } = {}) {
  const options = { method, headers };
  if (body) {
    headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(body);
  }
  let response;
  try {
    response = await fetch(path, options);
  } catch {
    throw new Error("Couldn’t reach Receipts. Check your connection and try again.");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error || "Something went wrong. Try again in a moment.");
  return data;
}

async function openSession() {
  let legacy = "";
  try {
    legacy = localStorage.getItem("receipts-visitor") || "";
    localStorage.setItem("receipts-visitor", legacy || "linked");
  } catch {
    /* cookies still carry the workspace */
  }
  const response = await fetch("/api/session", {
    method: "POST",
    headers: legacy && legacy !== "linked" ? { "x-visitor": legacy } : {},
  }).catch(() => null);
  if (!response || !response.ok) throw new Error("Couldn’t open your workspace. Check your connection and try again.");
}

function setMessage(selector, text = "", error = false) {
  const node = select(selector);
  node.textContent = text;
  node.toggleAttribute("data-error", error);
}

function setButton(selector, disabled, text) {
  const button = select(selector);
  button.disabled = disabled;
  if (text) button.querySelector("span").textContent = text;
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function icon(name) {
  const namespace = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(namespace, "svg");
  svg.classList.add("icon");
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS(namespace, "use");
  use.setAttribute("href", `#icon-${name}`);
  svg.append(use);
  return svg;
}

function numberLabel(value) {
  return String(value).padStart(2, "0");
}

function chipLabel(category) {
  return CATEGORY_LABELS[category] || category || "Uncategorized";
}

function formatDate(value) {
  return new Date(`${value}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function formatMonth(key) {
  const [year, month] = key.split("-").map(Number);
  return `${MONTHS[month - 1]} ${year}`;
}

function receiptItem(entry) {
  const item = element("li", "entry-card");
  item.dataset.id = entry.id;
  if (entry.id === state.justAdded || entry.id === state.justEdited) item.classList.add("is-new");

  const header = element("div", "entry-header");
  const time = element("time", "", formatDate(entry.date));
  time.dateTime = entry.date;
  header.append(time);
  if (!state.sample) {
    const actions = element("div", "entry-actions");
    const edit = element("button", "entry-action");
    edit.type = "button";
    edit.dataset.edit = entry.id;
    edit.setAttribute("aria-label", `Edit receipt from ${formatDate(entry.date)}`);
    edit.title = "Edit receipt";
    edit.append(icon("edit"));
    const remove = element("button", "entry-action");
    remove.type = "button";
    remove.dataset.receipt = entry.id;
    remove.setAttribute("aria-label", `Remove receipt from ${formatDate(entry.date)}`);
    remove.title = "Remove receipt";
    remove.append(icon("trash"));
    actions.append(edit, remove);
    header.append(actions);
  }
  item.append(header);

  if (entry.title) item.append(element("h4", "entry-title", entry.title));
  item.append(element("p", "entry-body", entry.body));
  if (entry.outcome) {
    const outcome = element("p", "entry-outcome");
    outcome.append(icon("trend"), element("span", "", entry.outcome));
    item.append(outcome);
  }
  if (entry.context) {
    const toggle = element("button", "link-button more-toggle");
    toggle.type = "button";
    toggle.setAttribute("aria-expanded", "false");
    toggle.textContent = "More detail";
    const context = element("p", "entry-context", entry.context);
    context.hidden = true;
    toggle.addEventListener("click", () => {
      const open = context.hidden;
      context.hidden = !open;
      toggle.setAttribute("aria-expanded", String(open));
      toggle.textContent = open ? "Hide detail" : "More detail";
    });
    item.append(toggle, context);
  }
  const chips = element("div", "entry-tags");
  if (entry.category || entry.tags.some((tag) => CATEGORIES.includes(tag))) {
    chips.append(element("span", "tag tag-category", chipLabel(entry.category || entry.tags.find((tag) => CATEGORIES.includes(tag)))));
  }
  for (const tag of entry.tags) {
    if (CATEGORIES.includes(tag)) continue;
    chips.append(element("span", "tag", tag));
  }
  if (chips.children.length) item.append(chips);
  return item;
}

function filterChips(container, entries, current, onPick) {
  const present = [...new Set(entries.flatMap((entry) => {
    const tags = entry.category && CATEGORIES.includes(entry.category) ? [entry.category] : [];
    return [...tags, ...entry.tags.filter((tag) => CATEGORIES.includes(tag))];
  }))].sort();
  const chips = present.length ? ["", ...present] : [];
  const node = select(container);
  node.hidden = !chips.length;
  node.replaceChildren(...chips.map((tag) => {
    const button = element("button", "filter", tag ? chipLabel(tag) : "All wins");
    button.type = "button";
    button.dataset.tag = tag;
    button.setAttribute("aria-pressed", String(tag === current));
    return button;
  }));
}

function renderLedger() {
  const entries = activeEntries();
  const query = state.query.trim().toLowerCase();
  const filtered = entries.filter((entry) => entryMatches(entry, state.filter, query));
  const loading = !state.sample && state.loading;
  const error = !state.sample && state.loadError;

  select("#ledger-count").firstChild.textContent = numberLabel(entries.length);
  select("#ledger-total").textContent = numberLabel(entries.length);
  select("#ledger-title").textContent = state.sample ? "Sample receipts" : "Your receipts";
  select("#ledger-label").textContent = state.sample ? "SAMPLE WORK LOG" : "WORK LOG";
  const active = state.filter || state.query ? `${filtered.length} MATCHING` : "NEWEST FIRST";
  select("#ledger-order").textContent = active;
  select("#sample-banner").hidden = !state.sample;
  select("#sample-shortcut").hidden = state.sample || (!entries.length && !error);
  select("#receipt-list").setAttribute("aria-busy", String(loading));
  select("#list-loading").hidden = !loading;
  select("#empty-state").hidden = loading || Boolean(error) || entries.length > 0;
  select("#no-results").hidden = loading || Boolean(error) || !entries.length || filtered.length > 0;
  select("#list-error").hidden = !error;
  select("#list-error-text").textContent = error || "";
  filterChips("#filters", entries, state.filter);
  const list = select("#entries");
  list.hidden = !filtered.length;
  list.replaceChildren(...filtered.map(receiptItem));
}

function animateNumber(node, to) {
  const from = Number(node.dataset.value || 0);
  node.dataset.value = String(to);
  if (from === to || matchMedia("(prefers-reduced-motion: reduce)").matches) {
    node.textContent = String(to);
    return;
  }
  const start = performance.now();
  const duration = 450;
  const tick = (now) => {
    const progress = Math.min((now - start) / duration, 1);
    node.textContent = String(Math.round(from + (to - from) * (1 - Math.pow(1 - progress, 3))));
    if (progress < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function renderMetrics() {
  const entries = activeEntries();
  const now = new Date();
  const thisMonth = monthKey(now);
  const inMonth = entries.filter((entry) => entry.date.startsWith(thisMonth));
  const withOutcomes = entries.filter((entry) => entry.outcome);
  const impact = entries.filter((entry) => (entry.category || entry.tags.find((tag) => CATEGORIES.includes(tag))) === "impact");
  animateNumber(select("#metric-total"), entries.length);
  animateNumber(select("#metric-month"), inMonth.length);
  animateNumber(select("#metric-outcomes"), withOutcomes.length);
  animateNumber(select("#metric-impact"), impact.length);
  select("#metric-month-note").textContent = `added in ${MONTHS[now.getMonth()]}`;
  select("#metric-outcomes-note").textContent = `of ${entries.length} recorded`;
}

function renderDistribution() {
  const entries = activeEntries();
  const counts = new Map();
  for (const entry of entries) {
    const category = entry.category && CATEGORIES.includes(entry.category)
      ? entry.category
      : entry.tags.find((tag) => CATEGORIES.includes(tag)) || "";
    counts.set(category, (counts.get(category) || 0) + 1);
  }
  const rows = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const node = select("#distribution");
  if (!rows.length) {
    node.replaceChildren(element("p", "distribution-empty", "Nothing to chart yet — log your first win."));
    return;
  }
  const total = entries.length;
  node.replaceChildren(...rows.map(([category, count]) => {
    const row = element("div", "distribution-row");
    const label = element("span", "distribution-label", chipLabel(category));
    const bar = element("span", "distribution-bar");
    const fill = element("span", "distribution-fill");
    fill.style.width = `${Math.round((count / total) * 100)}%`;
    bar.append(fill);
    const value = element("span", "distribution-value", String(count));
    row.append(label, bar, value);
    return row;
  }));
}

function renderObservations() {
  const entries = activeEntries();
  const list = select("#observations");
  list.replaceChildren();
  if (!entries.length) {
    list.append(element("li", "", "Observations appear once you’ve logged a few receipts. They’re calculated from your record — nothing invented."));
    return;
  }
  const items = [];
  const counts = new Map();
  for (const entry of entries) {
    const category = entry.category && CATEGORIES.includes(entry.category)
      ? entry.category
      : entry.tags.find((tag) => CATEGORIES.includes(tag)) || "";
    if (category) counts.set(category, (counts.get(category) || 0) + 1);
  }
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  if (top) items.push(`${chipLabel(top[0])} is your most documented category — ${top[1]} of ${entries.length} receipt${entries.length === 1 ? "" : "s"}.`);

  const now = new Date();
  const thisMonth = entries.filter((entry) => entry.date.startsWith(monthKey(now))).length;
  const previous = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const lastMonth = entries.filter((entry) => entry.date.startsWith(monthKey(previous))).length;
  if (thisMonth || lastMonth) {
    if (lastMonth) items.push(`${MONTHS[now.getMonth()]}: ${thisMonth} receipt${thisMonth === 1 ? "" : "s"} so far, ${thisMonth > lastMonth ? "up from" : thisMonth < lastMonth ? "down from" : "level with"} ${lastMonth} in ${MONTHS[previous.getMonth()]}.`);
    else items.push(`${thisMonth} receipt${thisMonth === 1 ? "" : "s"} logged in ${MONTHS[now.getMonth()]} so far.`);
  }

  const withOutcomes = entries.filter((entry) => entry.outcome).length;
  if (withOutcomes) items.push(`${withOutcomes} receipt${withOutcomes === 1 ? "" : "s"} record a measurable outcome — the strongest raw material for drafts.`);
  else items.push("No receipt records a measurable outcome yet. Adding numbers makes future drafts far stronger.");

  const byMonth = new Map();
  for (const entry of entries) byMonth.set(entry.date.slice(0, 7), (byMonth.get(entry.date.slice(0, 7)) || 0) + 1);
  const busiest = [...byMonth.entries()].sort((a, b) => b[1] - a[1])[0];
  if (busiest && byMonth.size > 1) items.push(`Busiest month on record: ${formatMonth(busiest[0])} with ${busiest[1]} receipt${busiest[1] === 1 ? "" : "s"}.`);

  const latestImpact = entries
    .filter((entry) => (entry.category || entry.tags.find((tag) => CATEGORIES.includes(tag))) === "impact")
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  if (latestImpact) items.push(`Most recent impact win: “${(latestImpact.title || latestImpact.body).slice(0, 80)}” (${formatDate(latestImpact.date)}).`);

  for (const text of items.slice(0, 4)) list.append(element("li", "", text));
}

function renderTimeline() {
  const entries = activeEntries();
  const months = [...new Set([...entries.map((entry) => entry.date.slice(0, 7)), monthKey(new Date())])].sort().reverse();
  const latest = months[0];
  if (!state.tlMonth) state.tlMonth = latest;
  select("#month-label").textContent = formatMonth(state.tlMonth);
  select("#month-latest").hidden = state.tlMonth === latest;

  const monthEntries = entries.filter((entry) => entry.date.startsWith(state.tlMonth));
  const query = state.tlQuery.trim().toLowerCase();
  const filtered = monthEntries.filter((entry) => entryMatches(entry, state.tlFilter, query));
  filterChips("#timeline-filters", entries, state.tlFilter);

  select("#month-label").textContent = `${formatMonth(state.tlMonth)} · ${monthEntries.length}`;
  const list = select("#timeline-list");
  list.hidden = !filtered.length;
  list.replaceChildren(...filtered.map(receiptItem));
  select("#timeline-empty").hidden = Boolean(filtered.length);
  select("#timeline-empty-text").textContent = monthEntries.length
    ? "Nothing in this month matches your search or filter."
    : "Nothing recorded this month.";
}

function draftRange() {
  const now = new Date();
  if (state.draftPeriod === "year") return { from: `${now.getFullYear()}-01-01`, to: `${now.getFullYear()}-12-31` };
  if (state.draftPeriod === "quarter") {
    const start = new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3, 1);
    const end = new Date(start.getFullYear(), start.getMonth() + 3, 0);
    return { from: localDate(start), to: localDate(end) };
  }
  if (state.draftPeriod === "month") {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    return { from: localDate(start), to: localDate(end) };
  }
  if (state.draftPeriod === "custom") {
    return { from: state.draftFrom || "", to: state.draftTo || "" };
  }
  return { from: "", to: "" };
}

function draftPool() {
  if (state.sample) return activeEntries();
  const { from, to } = draftRange();
  return activeEntries().filter((entry) => (!from || entry.date >= from) && (!to || entry.date <= to));
}

function renderDraftControls() {
  const pool = draftPool();
  const picked = state.pickMode ? pool.filter((entry) => state.picked.has(entry.id)) : pool;
  select("#period-custom").hidden = state.draftPeriod !== "custom";
  select("#picker-count").textContent = pool.length ? `(${pool.length} in range)` : "";
  const pickerList = select("#picker-list");
  if (state.pickMode && pool.length) {
    pickerList.replaceChildren(...pool.map((entry) => {
      const item = element("li");
      const label = element("label", "picker-item");
      const checkbox = element("input");
      checkbox.type = "checkbox";
      checkbox.dataset.pick = entry.id;
      checkbox.checked = state.picked.has(entry.id);
      const text = element("span", "", `${formatDate(entry.date)} — ${(entry.title || entry.body).slice(0, 70)}`);
      label.append(checkbox, text);
      item.append(label);
      return item;
    }));
  } else {
    pickerList.replaceChildren(...pool.slice(0, 8).map((entry) => {
      const item = element("li", "picker-item picker-preview", `${formatDate(entry.date)} — ${(entry.title || entry.body).slice(0, 70)}`);
      return item;
    }));
    if (pool.length > 8) pickerList.append(element("li", "picker-item picker-preview", `…and ${pool.length - 8} more`));
  }
  const note = select("#draft-note");
  if (state.sample) note.textContent = `Uses the fictional sample year (${pool.length} receipts).`;
  else if (!pool.length) note.textContent = "No receipts in this period yet.";
  else if (state.pickMode) note.textContent = picked.length ? `Uses ${picked.length} selected receipt${picked.length === 1 ? "" : "s"}.` : "Select at least one receipt.";
  else note.textContent = `Uses your ${pool.length} most recent receipt${pool.length === 1 ? "" : "s"} in range.`;
  setButton("#draft-button", !picked.length || state.drafting || (state.sample ? false : state.loading), state.drafting ? "Writing…" : "Generate draft");
  select("#draft-sample-banner").hidden = !state.sample;
}

function renderOutput() {
  const hasDraft = Boolean(state.draftText);
  select("#empty-draft").hidden = hasDraft;
  select("#draft-output").hidden = !hasDraft;
  if (!hasDraft) return;
  select("#output-title").textContent = state.draftKind ? `${formats[state.draftKind]} draft` : "Your draft";
  select("#output-text").textContent = state.draftText;
  const editor = select("#output-editor");
  editor.value = state.draftText;
  editor.hidden = !state.editingDraft;
  select("#output-text").hidden = state.editingDraft;
  select("#edit-toggle").textContent = state.editingDraft ? "Done editing" : "Edit text";
  const sources = state.draftSources;
  select("#sources").hidden = !sources.length;
  select("#sources-label").textContent = `Based on ${sources.length} receipt${sources.length === 1 ? "" : "s"}`;
  const list = select("#sources-list");
  list.replaceChildren(...sources.map((source) => {
    const item = element("li");
    item.append(element("time", "", formatDate(source.date)), element("span", "", source.text));
    return item;
  }));
}

function syncNav() {
  const links = [...document.querySelectorAll(".nav-link")];
  const observer = new IntersectionObserver((visible) => {
    for (const entry of visible) {
      if (!entry.isIntersecting) continue;
      const hash = `#${entry.target.id}`;
      for (const link of links) {
        const current = link.hash === hash;
        link.classList.toggle("is-current", current);
        if (current) link.setAttribute("aria-current", "location");
        else link.removeAttribute("aria-current");
      }
    }
  }, { rootMargin: "-40% 0px -55% 0px" });
  for (const section of document.querySelectorAll(".page")) observer.observe(section);
}

function render() {
  renderLedger();
  renderMetrics();
  renderDistribution();
  renderObservations();
  renderTimeline();
  renderDraftControls();
  renderOutput();
  syncButtons();
}

async function loadReceipts() {
  state.loading = true;
  state.loadError = "";
  render();
  try {
    state.entries = await api("/api/entries");
  } catch (error) {
    state.loadError = error.message;
  } finally {
    state.loading = false;
    render();
  }
}

function setSampleMode(sample) {
  state.sample = sample;
  state.filter = "";
  state.tlFilter = "";
  state.tlQuery = "";
  state.query = "";
  select("#search").value = "";
  select("#timeline-search").value = "";
  state.draftText = "";
  state.draftSources = [];
  state.editingDraft = false;
  setMessage("#draft-message");
  setMessage("#ledger-message");
  select("#insights-sample-banner").hidden = !sample;
  select("#draft-sample-banner").hidden = !sample;
  render();
}

async function showSample() {
  setMessage("#ledger-message", "Opening the sample year…");
  try {
    if (!state.sampleEntries.length) state.sampleEntries = await api("/api/entries?sample=1");
    setSampleMode(true);
    select("#insights").scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (error) {
    setMessage("#ledger-message", error.message, true);
  }
}

function updateCount(input, counter, max) {
  select(counter).textContent = `${input.value.length} / ${max}`;
}

function parseTags(value) {
  return [...new Set(value.split(",").map((tag) => tag.trim()).filter(Boolean))].slice(0, 8);
}

async function submitAdd() {
  if (state.adding) return;
  const input = select("#body");
  const body = input.value.trim();
  if (!body) {
    setMessage("#add-message", "Write down what you got done first.", true);
    input.focus();
    return;
  }
  state.adding = true;
  for (const field of ["#body", "#title", "#context", "#outcome", "#tags", "#date", "#category"]) select(field).readOnly = true;
  setMessage("#add-message");
  syncButtons();
  try {
    const receipt = await api("/api/entries", {
      method: "POST",
      body: {
        body,
        title: select("#title").value,
        context: select("#context").value,
        outcome: select("#outcome").value,
        category: select("#category").value,
        tags: parseTags(select("#tags").value),
        date: select("#date").value,
      },
    });
    state.justAdded = receipt.id;
    const shouldReload = Boolean(state.loadError);
    state.entries = [receipt, ...state.entries].sort((left, right) => right.date.localeCompare(left.date) || right.id - left.id);
    input.value = "";
    select("#title").value = "";
    select("#context").value = "";
    select("#outcome").value = "";
    select("#tags").value = "";
    updateCount(input, "#char-count", 500);
    select("#more-details").open = false;
    if (state.sample) setSampleMode(false);
    state.filter = "";
    state.query = "";
    select("#search").value = "";
    setMessage("#add-message", "Receipt filed.");
    if (shouldReload) await loadReceipts();
    else render();
    window.setTimeout(() => { state.justAdded = null; }, 700);
  } catch (error) {
    setMessage("#add-message", error.message, true);
  } finally {
    for (const field of ["#body", "#title", "#context", "#outcome", "#tags", "#date", "#category"]) select(field).readOnly = false;
    state.adding = false;
    syncButtons();
  }
}

function openEditDialog(id) {
  const entry = state.entries.find((item) => item.id === id);
  if (!entry) return;
  state.editing = id;
  select("#edit-body").value = entry.body;
  select("#edit-date").value = entry.date;
  select("#edit-category").value = entry.category || "";
  select("#edit-title").value = entry.title || "";
  select("#edit-context").value = entry.context || "";
  select("#edit-outcome").value = entry.outcome || "";
  select("#edit-tags").value = entry.tags.filter((tag) => !CATEGORIES.includes(tag)).join(", ");
  updateCount(select("#edit-body"), "#edit-char-count", 500);
  setMessage("#edit-message");
  const dialog = select("#edit-dialog");
  dialog.returnValue = "";
  dialog.showModal();
}

async function submitEdit() {
  if (state.savingEdit || !state.editing) return;
  const body = select("#edit-body").value.trim();
  if (!body) {
    setMessage("#edit-message", "Describe what you got done.", true);
    return;
  }
  state.savingEdit = true;
  setButton("#edit-save", true, "Saving…");
  setMessage("#edit-message");
  try {
    const updated = await api(`/api/entries?id=${state.editing}`, {
      method: "PATCH",
      body: {
        body,
        title: select("#edit-title").value,
        context: select("#edit-context").value,
        outcome: select("#edit-outcome").value,
        category: select("#edit-category").value,
        tags: parseTags(select("#edit-tags").value),
        date: select("#edit-date").value,
      },
    });
    state.entries = state.entries
      .map((entry) => (entry.id === updated.id ? updated : entry))
      .sort((left, right) => right.date.localeCompare(left.date) || right.id - left.id);
    state.justEdited = updated.id;
    select("#edit-dialog").close();
    setMessage("#ledger-message", "Receipt updated.");
    render();
    window.setTimeout(() => { state.justEdited = null; }, 700);
  } catch (error) {
    setMessage("#edit-message", error.message, true);
  } finally {
    state.savingEdit = false;
    setButton("#edit-save", false, "Save changes");
  }
}

const WRITING_STEPS = ["Reading your receipts…", "Grouping the evidence…", "Writing your draft…"];

async function submitDraft() {
  if (state.drafting) return;
  const kind = new FormData(select("#draft-form")).get("kind");
  const pool = draftPool();
  const ids = state.pickMode ? pool.filter((entry) => state.picked.has(entry.id)).map((entry) => entry.id) : null;
  const { from, to } = draftRange();
  state.drafting = true;
  syncButtons();
  const message = select("#draft-message");
  let step = 0;
  message.textContent = WRITING_STEPS[0];
  message.removeAttribute("data-error");
  const indicator = select("#writing-indicator");
  indicator.hidden = false;
  const cycle = window.setInterval(() => {
    step = (step + 1) % WRITING_STEPS.length;
    message.textContent = WRITING_STEPS[step];
  }, 2600);
  try {
    const { text, sources } = await api("/api/generate", {
      method: "POST",
      body: { kind, context: select("#draft-context").value, from: from || undefined, to: to || undefined, ids: ids || undefined, sample: state.sample || undefined },
    });
    state.draftKind = kind;
    state.draftText = text;
    state.draftSources = sources || [];
    state.editingDraft = false;
    renderOutput();
    setMessage("#draft-message", "Draft ready — review it before sharing.");
    select("#output-title").focus({ preventScroll: true });
    select("#draft-output").scrollIntoView({ behavior: "smooth", block: "nearest" });
  } catch (error) {
    setMessage("#draft-message", error.message, true);
  } finally {
    window.clearInterval(cycle);
    indicator.hidden = true;
    state.drafting = false;
    syncButtons();
  }
}

function syncButtons() {
  const busy = state.loading || state.adding || state.drafting || state.removing || state.savingEdit;
  setButton("#add-button", state.loading || state.adding, state.adding ? "Adding…" : "Add receipt");
  setButton("#show-sample", busy);
  setButton("#sample-shortcut", busy);
  for (const id of ["#exit-sample", "#exit-sample-2", "#exit-sample-3"]) setButton(id, busy);
  setButton("#retry", state.loading);
}

select("#add-form").addEventListener("submit", (event) => {
  event.preventDefault();
  submitAdd();
});

select("#body").addEventListener("input", (event) => updateCount(event.currentTarget, "#char-count", 500));
select("#edit-body").addEventListener("input", (event) => updateCount(event.currentTarget, "#edit-char-count", 500));

select("#search").addEventListener("input", (event) => {
  state.query = event.currentTarget.value;
  renderLedger();
});

select("#filters").addEventListener("click", (event) => {
  const button = event.target.closest("button[data-tag]");
  if (!button) return;
  state.filter = button.dataset.tag;
  renderLedger();
  [...select("#filters").children].find((filter) => filter.dataset.tag === state.filter)?.focus();
});

select("#entries").addEventListener("click", (event) => {
  const editButton = event.target.closest("button[data-edit]");
  if (editButton && !state.sample) {
    openEditDialog(Number(editButton.dataset.edit));
    return;
  }
  const removeButton = event.target.closest("button[data-receipt]");
  if (!removeButton || state.removing || state.sample) return;
  state.removeTarget = Number(removeButton.dataset.receipt);
  const dialog = select("#remove-dialog");
  dialog.returnValue = "";
  dialog.showModal();
});

select("#remove-dialog").addEventListener("close", async (event) => {
  const id = state.removeTarget;
  state.removeTarget = null;
  if (event.currentTarget.returnValue !== "remove" || !id) return;
  state.removing = true;
  syncButtons();
  setMessage("#ledger-message", "Removing receipt…");
  const card = select(`#entries li[data-id="${id}"], #timeline-list li[data-id="${id}"]`);
  card?.classList.add("is-leaving");
  if (card) await new Promise((resolve) => window.setTimeout(resolve, 200));
  try {
    await api(`/api/entries?id=${id}`, { method: "DELETE" });
    state.entries = state.entries.filter((entry) => entry.id !== id);
    state.draftText = "";
    state.draftSources = [];
    render();
    setMessage("#ledger-message", "Receipt removed.");
  } catch (error) {
    card?.classList.remove("is-leaving");
    setMessage("#ledger-message", error.message, true);
  } finally {
    state.removing = false;
    syncButtons();
  }
});

select("#edit-form").addEventListener("submit", (event) => {
  event.preventDefault();
  submitEdit();
});
select("#edit-cancel").addEventListener("click", () => select("#edit-dialog").close());

select("#timeline-filters").addEventListener("click", (event) => {
  const button = event.target.closest("button[data-tag]");
  if (!button) return;
  state.tlFilter = button.dataset.tag;
  renderTimeline();
  [...select("#timeline-filters").children].find((filter) => filter.dataset.tag === state.tlFilter)?.focus();
});

select("#timeline-search").addEventListener("input", (event) => {
  state.tlQuery = event.currentTarget.value;
  renderTimeline();
});

select("#timeline-list").addEventListener("click", (event) => {
  const editButton = event.target.closest("button[data-edit]");
  if (editButton && !state.sample) openEditDialog(Number(editButton.dataset.edit));
  const removeButton = event.target.closest("button[data-receipt]");
  if (removeButton && !state.sample && !state.removing) {
    state.removeTarget = Number(removeButton.dataset.receipt);
    const dialog = select("#remove-dialog");
    dialog.returnValue = "";
    dialog.showModal();
  }
});

function shiftMonth(key, delta) {
  const [year, month] = key.split("-").map(Number);
  const date = new Date(year, month - 1 + delta, 1);
  return monthKey(date);
}

select("#month-prev").addEventListener("click", () => {
  state.tlMonth = shiftMonth(state.tlMonth, -1);
  renderTimeline();
});
select("#month-next").addEventListener("click", () => {
  state.tlMonth = shiftMonth(state.tlMonth, 1);
  renderTimeline();
});
select("#month-latest").addEventListener("click", () => {
  state.tlMonth = "";
  renderTimeline();
});

select("#period").addEventListener("change", (event) => {
  state.draftPeriod = event.currentTarget.value;
  state.picked = new Set(draftPool().map((entry) => entry.id));
  renderDraftControls();
});

for (const id of ["#draft-from", "#draft-to"]) {
  select(id).addEventListener("change", (event) => {
    if (id === "#draft-from") state.draftFrom = event.currentTarget.value;
    else state.draftTo = event.currentTarget.value;
    state.picked = new Set(draftPool().map((entry) => entry.id));
    renderDraftControls();
  });
}

select("#receipt-picker").addEventListener("toggle", (event) => {
  state.pickMode = event.currentTarget.open;
  if (state.pickMode) state.picked = new Set(draftPool().map((entry) => entry.id));
  renderDraftControls();
});

select("#picker-list").addEventListener("change", (event) => {
  const checkbox = event.target.closest("input[data-pick]");
  if (!checkbox) return;
  const id = Number(checkbox.dataset.pick);
  if (checkbox.checked) state.picked.add(id);
  else state.picked.delete(id);
  renderDraftControls();
});

select("#pick-all").addEventListener("click", () => {
  state.picked = new Set(draftPool().map((entry) => entry.id));
  renderDraftControls();
});
select("#pick-none").addEventListener("click", () => {
  state.picked = new Set();
  renderDraftControls();
});

select("#draft-form").addEventListener("submit", (event) => {
  event.preventDefault();
  submitDraft();
});

select("#edit-toggle").addEventListener("click", () => {
  if (state.editingDraft) state.draftText = select("#output-editor").value;
  else select("#output-editor").value = state.draftText;
  state.editingDraft = !state.editingDraft;
  renderOutput();
  if (state.editingDraft) select("#output-editor").focus();
});

function currentDraftText() {
  return state.editingDraft ? select("#output-editor").value : state.draftText;
}

select("#copy-button").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(currentDraftText());
    setMessage("#copy-message", "Draft copied to your clipboard.");
  } catch {
    setMessage("#copy-message", "Couldn’t copy automatically. Select the text or download the draft instead.", true);
  }
});

select("#download-button").addEventListener("click", () => {
  const blob = new Blob([currentDraftText()], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = element("a");
  link.href = url;
  link.download = `${state.sample ? "sample-" : ""}receipts-${state.draftKind}-${localDate(new Date())}.txt`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  setMessage("#copy-message", "Draft download started.");
});

for (const id of ["#show-sample", "#sample-shortcut"]) select(id).addEventListener("click", showSample);
for (const id of ["#exit-sample", "#exit-sample-2", "#exit-sample-3"]) {
  select(id).addEventListener("click", () => {
    setSampleMode(false);
    select("#sample-shortcut").focus({ preventScroll: true });
  });
}
select("#retry").addEventListener("click", loadReceipts);

const revealObserver = new IntersectionObserver((visible) => {
  for (const entry of visible) {
    if (entry.isIntersecting) {
      entry.target.classList.add("is-visible");
      revealObserver.unobserve(entry.target);
    }
  }
}, { threshold: 0.08 });

for (const node of document.querySelectorAll(".reveal")) revealObserver.observe(node);

const today = new Date();
select("#date").value = localDate(today);
select("#stamp-date").textContent = today.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }).toUpperCase();
syncNav();

openSession()
  .then(loadReceipts)
  .catch((error) => {
    state.loading = false;
    state.loadError = error.message;
    render();
  });
