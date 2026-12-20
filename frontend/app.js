const fallbackDevices = [
  { name: "Cold Room Sensor 04", id: "SNS-0482", metric: "temperature", reading: "6.8", unit: "°C", status: "Online", seen: "Just now", icon: "⌁" },
  { name: "Greenhouse Humidity", id: "SNS-0317", metric: "humidity", reading: "68.2", unit: "%", status: "Online", seen: "12 sec ago", icon: "◉" },
  { name: "Water Pump 02", id: "ACT-0209", metric: "flow", reading: "14.6", unit: "L/min", status: "Warning", seen: "28 sec ago", icon: "⟳" },
  { name: "Ambient Pressure 01", id: "SNS-0104", metric: "pressure", reading: "101.3", unit: "kPa", status: "Offline", seen: "18 min ago", icon: "◌" },
];

const fallbackSummary = {
  devicesOnline: 3,
  devicesTotal: 4,
  eventsToday: 0,
  rulesTriggered: 0,
  refreshIntervalSeconds: 30,
};

const fallbackRules = [
  { id: "rule-cold-room-temp", name: "Cold room temperature high", metric: "temperature", operator: ">", threshold: 6.5, unit: "°C", severity: "critical", status: "active", location: "Storage A", lastTriggered: "Never" },
  { id: "rule-greenhouse-humidity", name: "Humidity threshold reached", metric: "humidity", operator: ">", threshold: 65, unit: "%", severity: "warning", status: "active", location: "Greenhouse", lastTriggered: "Never" },
  { id: "rule-pump-flow", name: "Flow rate below target", metric: "flow", operator: "<", threshold: 15, unit: "L/min", severity: "warning", status: "active", location: "Pump 02", lastTriggered: "Never" },
];
const metricUnits = { temperature: "°C", humidity: "%", flow: "L/min", pressure: "kPa" };

let devices = [];
let rules = [];
let activity = [];
let settings = { workspaceName: "NexusFlow", refreshIntervalSeconds: 30 };
let deviceTotal = 0;
let selectedDeviceStatus = "all";
let devicePage = 0;
const devicePageSize = 4;
let showAllDevices = false;

const chartSets = {
  temperature: {
    label: "Temperature", unit: "°C", min: 16, max: 32, ticks: ["32°", "28°", "24°", "20°", "16°"],
    values: { "1H": [21, 22, 20, 23, 24, 22, 25], "6H": [20, 22, 21, 25, 23, 26, 24, 27, 25, 28, 26, 29, 27], "24H": [18, 19, 21, 20, 22, 24, 23, 21, 25, 27, 24, 28, 26] },
  },
  humidity: {
    label: "Humidity", unit: "%", min: 30, max: 90, ticks: ["90%", "75%", "60%", "45%", "30%"],
    values: { "1H": [53, 55, 52, 59, 57, 61, 58], "6H": [44, 49, 47, 53, 50, 58, 55, 63, 59, 68, 65, 72, 68], "24H": [38, 42, 48, 45, 52, 57, 54, 50, 60, 66, 61, 74, 69] },
  },
  flow: {
    label: "Flow rate", unit: "L/min", min: 10, max: 20, ticks: ["20", "17.5", "15", "12.5", "10"],
    values: { "1H": [14.2, 14.4, 14.1, 14.8, 14.6, 14.9, 14.6], "6H": [13.8, 14.1, 13.9, 14.5, 14.2, 14.8, 14.3, 15.1, 14.9, 15.4, 14.8, 15.2, 14.6], "24H": [12.8, 13.1, 13.5, 13.2, 13.8, 14.1, 13.9, 14.4, 14.8, 14.5, 15.1, 14.9, 14.6] },
  },
  pressure: {
    label: "Pressure", unit: "kPa", min: 100, max: 102, ticks: ["102.0", "101.5", "101.0", "100.5", "100.0"],
    values: { "1H": [101.1, 101.2, 101.25, 101.18, 101.3, 101.28, 101.4], "6H": [100.8, 101, 100.95, 101.1, 101.05, 101.22, 101.18, 101.3, 101.26, 101.42, 101.35, 101.5, 101.4], "24H": [100.4, 100.55, 100.8, 100.7, 100.9, 101.05, 101.1, 100.95, 101.2, 101.35, 101.25, 101.55, 101.4] },
  },
};

let selectedRange = "6H";
let telemetryData = null;
let telemetryRequestId = 0;
let toastTimer;
let refreshTimer;
let editingDeviceId = null;
let editingRuleId = null;

function updateDateAndGreeting(now = new Date()) {
  const hour = now.getHours();
  const greeting = hour >= 5 && hour < 12 ? "Good morning"
    : hour >= 12 && hour < 17 ? "Good afternoon" : "Good evening";
  document.querySelector("#current-date").textContent = new Intl.DateTimeFormat(undefined, {
    weekday: "long", month: "long", day: "numeric",
  }).format(now).toUpperCase();
  document.querySelector("#time-greeting").textContent = greeting;
}

function renderDevices(query = "") {
  const rows = document.querySelector("#device-rows");
  const matching = devices.filter((device) => {
    const matchesQuery = `${device.name} ${device.id} ${device.status}`.toLowerCase().includes(query.toLowerCase());
    return matchesQuery && (selectedDeviceStatus === "all" || device.status.toLowerCase() === selectedDeviceStatus);
  });
  const pageSize = showAllDevices ? Math.max(1, matching.length) : devicePageSize;
  const pageCount = Math.max(1, Math.ceil(matching.length / pageSize));
  devicePage = Math.min(devicePage, pageCount - 1);
  const visible = matching.slice(devicePage * pageSize, (devicePage + 1) * pageSize);
  rows.innerHTML = visible.map((device, index) => {
    const statusClass = device.status.toLowerCase();
    return `<tr>
      <td><div class="device-name"><span class="device-icon icon-${index % 4 + 1}">${escapeHtml(device.icon)}</span><span>${escapeHtml(device.name)}<small class="device-id">${escapeHtml(device.id)}</small></span></div></td>
      <td><span class="reading-value">${escapeHtml(device.reading)}</span> <span class="unit">${escapeHtml(device.unit)}</span></td>
      <td><span class="status-pill ${escapeHtml(statusClass)}"><span class="status-dot ${statusClass === "online" ? "green" : statusClass === "warning" ? "amber" : "gray"}"></span> ${escapeHtml(device.status)}</span></td>
      <td>${escapeHtml(device.seen)}</td>
      <td class="device-actions"><button class="row-action device-edit" type="button" data-device-id="${escapeHtml(device.id)}" aria-label="Edit ${escapeHtml(device.name)}">Edit</button><button class="row-action danger device-delete" type="button" data-device-id="${escapeHtml(device.id)}" aria-label="Remove ${escapeHtml(device.name)}">Remove</button></td>
    </tr>`;
  }).join("");
  document.querySelector("#device-count").textContent = visible.length;
  document.querySelector("#device-total").textContent = matching.length;
  document.querySelector("#empty-state").hidden = matching.length > 0;
  rows.hidden = matching.length === 0;
  document.querySelector("#device-page-status").textContent = `Page ${devicePage + 1} of ${pageCount}`;
  document.querySelector("#previous-devices").disabled = devicePage === 0;
  document.querySelector("#next-devices").disabled = devicePage >= pageCount - 1;
  document.querySelector("#previous-devices").parentElement.hidden = showAllDevices;
  document.querySelector("#view-all-devices").innerHTML = showAllDevices ? "Show less <span>↑</span>" : "View all <span>→</span>";
  rows.querySelectorAll(".device-edit").forEach((button) => button.addEventListener("click", () => {
    const device = devices.find((item) => item.id === button.dataset.deviceId);
    if (device) openDeviceForm(device);
  }));
  rows.querySelectorAll(".device-delete").forEach((button) => button.addEventListener("click", async () => {
    const device = devices.find((item) => item.id === button.dataset.deviceId);
    if (!device || !window.confirm(`Remove ${device.name} from this workspace?`)) return;
    try {
      await fetchJson(`/api/devices/${encodeURIComponent(device.id)}`, { method: "DELETE" });
      devicePage = 0;
      await loadDashboardData();
      showToast("Device removed.");
    } catch (error) { showToast(error.message || "Could not remove the device."); }
  }));
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;",
  })[character]);
}

function formatRuleCondition(rule) {
  const metric = chartSets[rule.metric]?.label || rule.metric;
  return `${metric} ${rule.operator} ${rule.threshold} ${rule.unit}${rule.location ? ` · ${rule.location}` : ""}`;
}

function formatEventTime(isoDate) {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return "Time unavailable";
  const minutes = Math.max(0, Math.floor((Date.now() - date.getTime()) / 60_000));
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} hr ago`;
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(date);
}

function renderRules() {
  const preview = document.querySelector("#rule-list");
  const managed = document.querySelector("#rules-management-list");
  const severityIcon = { critical: "!", warning: "↗", info: "i" };
  const recent = [...rules].reverse().slice(0, 4);
  preview.innerHTML = recent.map((rule) => {
    const severity = ["critical", "warning", "info"].includes(rule.severity) ? rule.severity : "info";
    return `<article class="rule-item"><span class="rule-symbol rule-${severity}">${severityIcon[severity]}</span><div class="rule-copy"><strong>${escapeHtml(rule.name)}</strong><span>${escapeHtml(formatRuleCondition(rule))}</span></div><span class="rule-time">${escapeHtml(rule.lastTriggered || "Never")}</span></article>`;
  }).join("");
  managed.innerHTML = rules.map((rule) => `<div class="managed-rule"><div class="rule-copy"><strong>${escapeHtml(rule.name)}</strong><span>${escapeHtml(formatRuleCondition(rule))} · ${escapeHtml(rule.status)}</span></div><button class="row-action rule-edit" type="button" data-rule-id="${escapeHtml(rule.id)}" aria-label="Edit ${escapeHtml(rule.name)}">Edit</button><button class="rule-toggle" type="button" data-rule-id="${escapeHtml(rule.id)}" data-status="${escapeHtml(rule.status)}">${rule.status === "active" ? "Pause" : "Activate"}</button><button class="row-action danger rule-delete" type="button" data-rule-id="${escapeHtml(rule.id)}" aria-label="Delete ${escapeHtml(rule.name)}">Delete</button></div>`).join("")
    || '<p class="dialog-empty">No rules yet. Add one using the form above.</p>';
  document.querySelector("#active-rule-count").textContent = rules.filter((rule) => rule.status === "active").length;
  document.querySelector("#notification-dot").hidden = !activity.some((event) => event.type === "rule.triggered" && !event.read);
  renderNotifications();
  renderActivity();
  managed.querySelectorAll(".rule-edit").forEach((button) => button.addEventListener("click", () => {
    const rule = rules.find((item) => item.id === button.dataset.ruleId);
    if (rule) openRuleForm(rule);
  }));
  managed.querySelectorAll(".rule-toggle").forEach((button) => button.addEventListener("click", async () => {
    const status = button.dataset.status === "active" ? "paused" : "active";
    try {
      await fetchJson(`/api/rules/${encodeURIComponent(button.dataset.ruleId)}`, { method: "PATCH", body: JSON.stringify({ status }) });
      await loadDashboardData();
      showToast(`Rule ${status === "active" ? "activated" : "paused"}.`);
    } catch (error) {
      showToast(error.message || "Could not update the rule.");
    }
  }));
  managed.querySelectorAll(".rule-delete").forEach((button) => button.addEventListener("click", async () => {
    const rule = rules.find((item) => item.id === button.dataset.ruleId);
    if (!rule || !window.confirm(`Delete the rule “${rule.name}”?`)) return;
    try {
      await fetchJson(`/api/rules/${encodeURIComponent(rule.id)}`, { method: "DELETE" });
      await loadDashboardData();
      showToast("Rule deleted.");
    } catch (error) { showToast(error.message || "Could not delete the rule."); }
  }));
}

function renderActivity() {
  const list = document.querySelector("#activity-list");
  list.innerHTML = activity.map((event) => {
    const state = event.severity === "critical" ? "critical" : event.type === "rule.triggered" ? "active" : "paused";
    return `<article class="activity-item"><span class="activity-mark ${state}">${state === "active" ? "✓" : state === "critical" ? "!" : "•"}</span><div><strong>${escapeHtml(event.title)}</strong><span>${escapeHtml(event.message)}</span></div><small>${escapeHtml(formatEventTime(event.createdAt))}</small></article>`;
  }).join("") || '<p class="dialog-empty">No activity yet. Device and rule changes will appear here.</p>';
}

function setActiveNavigation(section) {
  document.querySelectorAll(".nav-item[data-section]").forEach((link) => {
    const active = link.dataset.section === section;
    link.classList.toggle("is-active", active);
    if (active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  const current = document.querySelector(`.nav-item[data-section="${section}"]`);
  const label = current?.cloneNode(true);
  label?.querySelectorAll(".nav-count, .nav-dot").forEach((badge) => badge.remove());
  document.querySelector(".breadcrumbs strong").textContent = label?.textContent.trim().replace(/\s+/g, " ") || "Overview";
}

function renderNotifications() {
  const list = document.querySelector("#notifications-list");
  const alerts = activity.filter((event) => event.type === "rule.triggered");
  list.innerHTML = alerts.map((event) => `<article class="notification-item ${event.read ? "is-read" : ""}"><strong>${escapeHtml(event.title)}</strong><span>${escapeHtml(event.message)}</span><small>${escapeHtml(formatEventTime(event.createdAt))}</small></article>`).join("")
    || '<p class="dialog-empty">No recent active alerts.</p>';
  document.querySelector("#mark-notifications-read").disabled = !alerts.some((event) => !event.read);
}

function renderSummary(summary) {
  const fields = ["devicesOnline", "devicesTotal", "eventsToday", "rulesTriggered", "refreshIntervalSeconds"];
  if (!summary || fields.some((field) => !Number.isFinite(summary[field]) || summary[field] < 0) || summary.devicesOnline > summary.devicesTotal) {
    throw new Error("summary API returned an invalid response");
  }

  document.querySelector("#summary-online").textContent = summary.devicesOnline;
  document.querySelector("#summary-total").textContent = `/ ${summary.devicesTotal}`;
  document.querySelector("#summary-online-foot").textContent = `${summary.devicesOnline} connected · ${summary.devicesTotal - summary.devicesOnline} offline`;
  deviceTotal = summary.devicesTotal;
  document.querySelector("#device-total").textContent = deviceTotal;
  document.querySelector("#device-nav-count").textContent = summary.devicesOnline;
  document.querySelector("#plan-device-count").textContent = `${summary.devicesOnline} online · ${deviceTotal} total`;
  document.querySelector("#summary-events").textContent = summary.eventsToday;
  document.querySelector("#summary-rules").textContent = summary.rulesTriggered;
  document.querySelector("#summary-response").textContent = summary.refreshIntervalSeconds || "Off";
  document.querySelector("#summary-response-unit").textContent = summary.refreshIntervalSeconds ? "sec" : "";
}

function normalizeDevices(payload) {
  if (!payload || !Array.isArray(payload.items)) throw new Error("devices API returned an invalid response");
  return payload.items.map((item) => {
    if (!item || typeof item.id !== "string" || typeof item.name !== "string" || !Number.isFinite(item.reading)
      || !Object.hasOwn(metricUnits, item.metric)
      || typeof item.unit !== "string" || typeof item.status !== "string" || typeof item.lastSeen !== "string") {
      throw new Error("devices API returned an invalid device");
    }
    const fallback = fallbackDevices.find((device) => device.id === item.id);
    const status = item.status.toLowerCase();
    return {
      id: item.id,
      name: item.name,
      metric: item.metric,
      reading: String(item.reading),
      unit: item.unit,
      status: status.charAt(0).toUpperCase() + status.slice(1),
      seen: item.lastSeen,
      icon: fallback?.icon || "◉",
    };
  });
}

async function fetchJson(path, options = {}) {
  const headers = { Accept: "application/json", ...(options.body ? { "Content-Type": "application/json" } : {}), ...options.headers };
  const response = await fetch(path, { ...options, headers });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload.error?.message || `request failed with ${response.status}`);
    error.fields = payload.error?.fields || [];
    throw error;
  }
  return payload;
}

async function loadTelemetry() {
  const metricName = document.querySelector("#metric-select").value;
  const range = selectedRange;
  const requestId = ++telemetryRequestId;
  const source = document.querySelector("#telemetry-data-source");
  source.textContent = "Loading selected metric and range…";
  renderChart();

  try {
    const payload = await fetchJson(`/api/telemetry?metric=${encodeURIComponent(metricName)}&range=${encodeURIComponent(range)}`);
    if (payload.metric !== metricName || payload.range !== range || payload.unit !== chartSets[metricName].unit
      || !Array.isArray(payload.values)
      || payload.values.some((value) => !Number.isFinite(value))) {
      throw new Error("telemetry API returned an invalid response");
    }
    if (requestId !== telemetryRequestId) return;
    telemetryData = payload;
    renderChart();
    source.textContent = `${payload.values.length} saved readings in this range`;
  } catch {
    if (requestId !== telemetryRequestId) return;
    telemetryData = null;
    renderChart();
    source.textContent = "Could not load readings. Check the server and refresh.";
  }
}

async function loadDashboardData() {
  let usingFallback = false;
  const [summaryResult, devicesResult, rulesResult, activityResult, settingsResult] = await Promise.allSettled([
    fetchJson("/api/summary"),
    fetchJson("/api/devices"),
    fetchJson("/api/rules"),
    fetchJson("/api/activity"),
    fetchJson("/api/settings"),
  ]);

  if (summaryResult.status === "fulfilled") {
    try {
      renderSummary(summaryResult.value);
    } catch {
      renderSummary({ devicesOnline: 0, devicesTotal: 0, eventsToday: 0, rulesTriggered: 0, refreshIntervalSeconds: 0 });
      usingFallback = true;
    }
  } else {
    renderSummary({ devicesOnline: 0, devicesTotal: 0, eventsToday: 0, rulesTriggered: 0, refreshIntervalSeconds: 0 });
    usingFallback = true;
  }

  if (devicesResult.status === "fulfilled") {
    try {
      devices = normalizeDevices(devicesResult.value);
    } catch {
      devices = [];
      usingFallback = true;
    }
  } else {
    devices = [];
    usingFallback = true;
  }

  if (rulesResult.status === "fulfilled" && Array.isArray(rulesResult.value.items)) {
    rules = rulesResult.value.items;
  } else {
    rules = [];
    usingFallback = true;
  }

  if (activityResult.status === "fulfilled" && Array.isArray(activityResult.value.items)) activity = activityResult.value.items;
  else { activity = []; usingFallback = true; }
  if (settingsResult.status === "fulfilled") settings = settingsResult.value;
  else { settings = { workspaceName: "NexusFlow", refreshIntervalSeconds: 0 }; usingFallback = true; }

  renderDevices(document.querySelector("#device-search").value.trim());
  renderRules();
  renderActivity();
  document.querySelector("#workspace-name-display").textContent = settings.workspaceName;
  document.querySelector("#workspace-name").value = settings.workspaceName;
  document.querySelector("#refresh-interval").value = String(settings.refreshIntervalSeconds);
  applyAutoRefresh();
  document.querySelector("#dashboard-data-source").textContent = usingFallback
    ? "Some workspace data could not be loaded. Refresh to try again."
    : "Saved workspace data · updated just now";
}

function applyAutoRefresh() {
  clearInterval(refreshTimer);
  const seconds = Number(settings.refreshIntervalSeconds) || 0;
  if (seconds > 0) refreshTimer = setInterval(async () => {
    await loadDashboardData();
    await loadTelemetry();
  }, seconds * 1000);
}

function openDeviceForm(device = null) {
  editingDeviceId = device?.id || null;
  document.querySelector("#device-dialog-title").textContent = device ? "Edit device" : "Add device";
  document.querySelector("#device-submit-label").textContent = device ? "Save device" : "Add device";
  document.querySelector("#device-status-field").hidden = !device;
  document.querySelector("#device-name").value = device?.name || "";
  document.querySelector("#device-metric").value = device?.metric || "temperature";
  document.querySelector("#device-reading").value = device?.reading ?? 22;
  document.querySelector("#device-status").value = device?.status?.toLowerCase() || "online";
  showDialog("#device-dialog");
}

async function submitDevice(event) {
  event.preventDefault();
  const wasEditing = Boolean(editingDeviceId);
  const payload = {
    name: document.querySelector("#device-name").value,
    metric: document.querySelector("#device-metric").value,
    reading: Number(document.querySelector("#device-reading").value),
  };
  if (editingDeviceId) payload.status = document.querySelector("#device-status").value;
  try {
    const path = editingDeviceId ? `/api/devices/${encodeURIComponent(editingDeviceId)}` : "/api/devices";
    await fetchJson(path, { method: editingDeviceId ? "PATCH" : "POST", body: JSON.stringify(payload) });
    document.querySelector("#device-dialog").close();
    document.querySelector("#device-form").reset();
    editingDeviceId = null;
    devicePage = 0;
    await loadDashboardData();
    showToast(wasEditing ? "Device updated." : "Device added.");
  } catch (error) {
    showToast(error.message || "Could not save the device.");
  }
}

function openRuleForm(rule = null) {
  const form = document.querySelector("#rule-form");
  editingRuleId = rule?.id || null;
  form.reset();
  if (rule) {
    document.querySelector("#rule-name").value = rule.name;
    document.querySelector("#rule-metric").value = rule.metric;
    document.querySelector("#rule-operator").value = rule.operator;
    document.querySelector("#rule-threshold").value = rule.threshold;
    document.querySelector("#rule-severity").value = rule.severity;
    document.querySelector("#rule-location").value = rule.location || "";
  }
  document.querySelector("#rule-unit").textContent = metricUnits[document.querySelector("#rule-metric").value];
  document.querySelector("#rule-submit-label").textContent = rule ? "Save rule" : "Validate & add rule";
  document.querySelector("#cancel-rule-edit").hidden = !rule;
  showDialog("#rules-dialog");
}

async function submitRule(event) {
  event.preventDefault();
  const metric = document.querySelector("#rule-metric").value;
  const payload = {
    name: document.querySelector("#rule-name").value,
    metric,
    operator: document.querySelector("#rule-operator").value,
    threshold: Number(document.querySelector("#rule-threshold").value),
    unit: metricUnits[metric],
    severity: document.querySelector("#rule-severity").value,
  };
  const location = document.querySelector("#rule-location").value.trim();
  if (location || editingRuleId) payload.location = location;
  try {
    const validationPayload = { ...payload };
    if (validationPayload.location === "") delete validationPayload.location;
    await fetchJson("/api/rules/validate", { method: "POST", body: JSON.stringify(validationPayload) });
    const endpoint = editingRuleId ? `/api/rules/${encodeURIComponent(editingRuleId)}` : "/api/rules";
    await fetchJson(endpoint, { method: editingRuleId ? "PATCH" : "POST", body: JSON.stringify(payload) });
    document.querySelector("#rules-dialog").close();
    document.querySelector("#rule-form").reset();
    editingRuleId = null;
    document.querySelector("#cancel-rule-edit").hidden = true;
    document.querySelector("#rule-submit-label").textContent = "Validate & add rule";
    await loadDashboardData();
    showToast("Rule saved. New readings will be checked against it.");
  } catch (error) {
    showToast(error.message || "Could not save the rule.");
  }
}

async function generateReadings() {
  const button = document.querySelector("#simulate-readings");
  button.disabled = true;
  button.textContent = "Generating…";
  try {
    await fetchJson("/api/simulation/tick", { method: "POST" });
    await loadDashboardData();
    await loadTelemetry();
    showToast("New simulated readings saved; active rules were checked.");
  } catch (error) { showToast(error.message || "Could not generate readings."); }
  finally { button.disabled = false; button.textContent = "Generate readings"; }
}

async function saveSettings(event) {
  event.preventDefault();
  const payload = {
    workspaceName: document.querySelector("#workspace-name").value,
    refreshIntervalSeconds: Number(document.querySelector("#refresh-interval").value),
  };
  try {
    settings = await fetchJson("/api/settings", { method: "PATCH", body: JSON.stringify(payload) });
    document.querySelector("#workspace-name-display").textContent = settings.workspaceName;
    document.querySelector("#settings-data-state").textContent = "Settings saved on this computer.";
    applyAutoRefresh();
    await loadDashboardData();
    showToast("Workspace settings saved.");
  } catch (error) { showToast(error.message || "Could not save workspace settings."); }
}

async function markNotificationsRead() {
  try {
    await fetchJson("/api/notifications/read", { method: "POST" });
    await loadDashboardData();
    showToast("Notifications marked as read.");
  } catch (error) { showToast(error.message || "Could not update notifications."); }
}

function showDialog(selector) {
  const dialog = document.querySelector(selector);
  if (!dialog.open) dialog.showModal();
}

function openSettings() {
  setActiveNavigation("settings");
  showDialog("#settings-dialog");
}

async function refreshRules() {
  await loadDashboardData();
}

function linePath(points) {
  return points.map(([x, y], index) => `${index === 0 ? "M" : "L"} ${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
}

function renderChart() {
  const metricName = document.querySelector("#metric-select").value;
  const metric = chartSets[metricName];
  const values = telemetryData?.metric === metricName && telemetryData?.range === selectedRange
    ? telemetryData.values : [];
  if (!values.length) {
    document.querySelector("#chart-line").setAttribute("d", "");
    document.querySelector("#chart-area-fill").setAttribute("d", "");
    document.querySelector("#chart-points").innerHTML = "";
    document.querySelector("#current-reading").textContent = "No readings yet";
    document.querySelector("#chart-legend-label").textContent = metric.label;
    document.querySelector("#y-axis").innerHTML = "";
    return;
  }
  const dataMin = Math.min(...values);
  const dataMax = Math.max(...values);
  const padding = Math.max((dataMax - dataMin) * 0.2, metric.unit === "kPa" ? 0.02 : 0.2);
  const min = Math.floor((dataMin - padding) * 100) / 100;
  const max = Math.ceil((dataMax + padding) * 100) / 100;
  const width = 840;
  const height = 204;
  const totalMinutes = selectedRange === "1H" ? 60 : selectedRange === "24H" ? 1440 : 360;
  const now = Date.now();
  const start = now - totalMinutes * 60_000;
  const points = values.map((value, index) => [Math.max(0, Math.min(width, (Date.parse(telemetryData.entries[index].createdAt) - start) / (now - start) * width)), 12 + (max - value) / (max - min) * (height - 12)]);
  const path = linePath(points);
  document.querySelector("#chart-line").setAttribute("d", path);
  document.querySelector("#chart-area-fill").setAttribute("d", values.length > 1 ? `${path} L ${points.at(-1)[0]} ${height} L ${points[0][0]} ${height} Z` : "");
  document.querySelector("#chart-points").innerHTML = points.map(([x, y], index) => index === points.length - 1 ? `<circle class="chart-point" cx="${x}" cy="${y}" r="4.5"/>` : "").join("");
  document.querySelector("#chart-legend-label").textContent = metric.label;
  const apiReading = telemetryData?.metric === metricName ? telemetryData.currentReading : undefined;
  document.querySelector("#current-reading").textContent = apiReading === null ? "No online device"
    : `${Number.isFinite(apiReading) ? apiReading : values.at(-1)} ${metric.unit}`;
  const tickPrecision = metric.unit === "kPa" ? 2 : 1;
  const ticks = Array.from({ length: 5 }, (_, index) => {
    const value = max - ((max - min) * index / 4);
    return metric.unit === "°C" ? `${value.toFixed(0)}°` : `${value.toFixed(tickPrecision)}${metric.unit === "%" ? "%" : ""}`;
  });
  document.querySelector("#y-axis").innerHTML = ticks.map((tick) => `<span>${tick}</span>`).join("");
  const timeFormat = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });
  const intervals = Array.from({ length: 7 }, (_, index) => timeFormat.format(new Date(now - totalMinutes * (6 - index) / 6 * 60_000)));
  document.querySelector("#x-axis").innerHTML = intervals.map((label) => `<span>${label}</span>`).join("");
  document.querySelector("#telemetry-chart").setAttribute("aria-label", `Simulated ${metric.label.toLowerCase()} readings for ${selectedRange}`);
}

function showToast(message) {
  const toast = document.querySelector("#toast");
  toast.textContent = message;
  toast.classList.add("is-visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("is-visible"), 2600);
}

document.querySelector("#device-search").addEventListener("input", (event) => {
  devicePage = 0;
  renderDevices(event.target.value.trim());
});
document.querySelector("#metric-select").addEventListener("change", loadTelemetry);
document.querySelectorAll(".range-button").forEach((button) => {
  button.addEventListener("click", async () => {
    selectedRange = button.dataset.range;
    document.querySelectorAll(".range-button").forEach((item) => item.classList.toggle("is-selected", item === button));
    await loadTelemetry();
  });
});
document.querySelector("#add-device").addEventListener("click", () => openDeviceForm());
document.querySelector("#device-form").addEventListener("submit", submitDevice);
document.querySelector("#add-rule").addEventListener("click", () => openRuleForm());
document.querySelector("#rule-form").addEventListener("submit", submitRule);
document.querySelector("#cancel-rule-edit").addEventListener("click", () => openRuleForm());
document.querySelector("#rule-metric").addEventListener("change", (event) => {
  document.querySelector("#rule-unit").textContent = metricUnits[event.target.value];
});
document.querySelector("#device-filter").addEventListener("change", (event) => {
  selectedDeviceStatus = event.currentTarget.value;
  devicePage = 0;
  renderDevices(document.querySelector("#device-search").value.trim());
});
document.querySelector("#previous-devices").addEventListener("click", () => {
  if (devicePage > 0) devicePage -= 1;
  renderDevices(document.querySelector("#device-search").value.trim());
});
document.querySelector("#next-devices").addEventListener("click", () => {
  devicePage += 1;
  renderDevices(document.querySelector("#device-search").value.trim());
});
document.querySelector("#view-all-devices").addEventListener("click", (event) => {
  showAllDevices = !showAllDevices;
  if (showAllDevices) {
    document.querySelector("#device-search").value = "";
    selectedDeviceStatus = "all";
    document.querySelector("#device-filter").value = "all";
  }
  devicePage = 0;
  renderDevices();
  document.querySelector("#devices").scrollIntoView({ behavior: "smooth", block: "start" });
});
document.querySelector("#view-all-rules").addEventListener("click", (event) => {
  event.preventDefault();
  showDialog("#rules-dialog");
});
document.querySelector("#notification-button").addEventListener("click", () => showDialog("#notifications-dialog"));
document.querySelector("#settings-link").addEventListener("click", (event) => {
  event.preventDefault();
  openSettings();
});
document.querySelector("#workspace-picker").addEventListener("click", openSettings);
document.querySelector("#profile-settings").addEventListener("click", openSettings);
document.querySelector("#refresh-dashboard").addEventListener("click", async () => {
  document.querySelector("#settings-data-state").textContent = "Refreshing workspace data…";
  await loadDashboardData();
  await loadTelemetry();
  document.querySelector("#settings-data-state").textContent = "Workspace data refreshed just now.";
});
document.querySelector("#simulate-readings").addEventListener("click", generateReadings);
document.querySelector("#settings-form").addEventListener("submit", saveSettings);
document.querySelector("#mark-notifications-read").addEventListener("click", markNotificationsRead);
document.querySelectorAll("[data-dialog-close]").forEach((button) => button.addEventListener("click", () => {
  document.querySelector(`#${button.dataset.dialogClose}`).close();
  if (button.dataset.dialogClose === "settings-dialog") setActiveNavigation(location.hash.slice(1) || "overview");
}));
document.querySelector("#settings-dialog").addEventListener("close", () => setActiveNavigation(location.hash.slice(1) || "overview"));
document.querySelectorAll(".nav-item[data-section]").forEach((link) => link.addEventListener("click", () => setActiveNavigation(link.dataset.section)));
window.addEventListener("hashchange", () => setActiveNavigation(location.hash.slice(1) || "overview"));
document.querySelector(".notice-close").addEventListener("click", () => document.querySelector(".demo-notice").remove());

renderDevices();
updateDateAndGreeting();
setInterval(updateDateAndGreeting, 60_000);
renderChart();
loadDashboardData();
loadTelemetry();
