const fallbackDevices = [
  { name: "Cold Room Sensor 04", id: "SNS-0482", reading: "6.8", unit: "°C", status: "Online", seen: "Just now", icon: "⌁" },
  { name: "Greenhouse Humidity", id: "SNS-0317", reading: "68.2", unit: "%", status: "Online", seen: "12 sec ago", icon: "◉" },
  { name: "Water Pump 02", id: "ACT-0209", reading: "14.6", unit: "L/min", status: "Warning", seen: "28 sec ago", icon: "⟳" },
  { name: "Ambient Pressure 01", id: "SNS-0104", reading: "101.3", unit: "kPa", status: "Offline", seen: "18 min ago", icon: "◌" },
];

const fallbackSummary = {
  devicesOnline: 3,
  devicesTotal: 4,
  eventsToday: 248,
  rulesTriggered: 3,
  responseTimeMs: 84,
};

const fallbackRules = [
  { id: "rule-cold-room-temp", name: "Cold room temperature high", metric: "temperature", operator: ">", threshold: 8, unit: "°C", severity: "critical", status: "active", location: "Storage A", lastTriggered: "2m ago" },
  { id: "rule-greenhouse-humidity", name: "Humidity threshold reached", metric: "humidity", operator: ">", threshold: 70, unit: "%", severity: "warning", status: "active", location: "Greenhouse", lastTriggered: "18m ago" },
  { id: "rule-pump-flow", name: "Flow rate below target", metric: "flow", operator: "<", threshold: 12, unit: "L/min", severity: "warning", status: "active", location: "Pump 02", lastTriggered: "41m ago" },
];
const metricUnits = { temperature: "°C", humidity: "%", flow: "L/min", pressure: "kPa" };

let devices = fallbackDevices;
let rules = fallbackRules;
let deviceTotal = fallbackSummary.devicesTotal;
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
  pressure: {
    label: "Pressure", unit: "kPa", min: 100, max: 102, ticks: ["102.0", "101.5", "101.0", "100.5", "100.0"],
    values: { "1H": [101.1, 101.2, 101.25, 101.18, 101.3, 101.28, 101.4], "6H": [100.8, 101, 100.95, 101.1, 101.05, 101.22, 101.18, 101.3, 101.26, 101.42, 101.35, 101.5, 101.4], "24H": [100.4, 100.55, 100.8, 100.7, 100.9, 101.05, 101.1, 100.95, 101.2, 101.35, 101.25, 101.55, 101.4] },
  },
};

let selectedRange = "6H";
let telemetryData = null;
let telemetryRequestId = 0;
let toastTimer;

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

function renderRules() {
  const preview = document.querySelector("#rule-list");
  const managed = document.querySelector("#rules-management-list");
  const severityIcon = { critical: "!", warning: "↗", info: "i" };
  const recent = [...rules].reverse().slice(0, 4);
  preview.innerHTML = recent.map((rule) => {
    const severity = ["critical", "warning", "info"].includes(rule.severity) ? rule.severity : "info";
    return `<article class="rule-item"><span class="rule-symbol rule-${severity}">${severityIcon[severity]}</span><div class="rule-copy"><strong>${escapeHtml(rule.name)}</strong><span>${escapeHtml(formatRuleCondition(rule))}</span></div><span class="rule-time">${escapeHtml(rule.lastTriggered || "Never")}</span></article>`;
  }).join("");
  managed.innerHTML = rules.map((rule) => `<div class="managed-rule"><div class="rule-copy"><strong>${escapeHtml(rule.name)}</strong><span>${escapeHtml(formatRuleCondition(rule))} · ${escapeHtml(rule.status)}</span></div><button class="rule-toggle" type="button" data-rule-id="${escapeHtml(rule.id)}" data-status="${escapeHtml(rule.status)}">${rule.status === "active" ? "Pause" : "Activate"}</button></div>`).join("")
    || '<p class="dialog-empty">No rules yet. Add one using the form above.</p>';
  document.querySelector("#active-rule-count").textContent = rules.filter((rule) => rule.status === "active").length;
  document.querySelector("#notification-dot").hidden = !rules.some((rule) => rule.status === "active" && rule.lastTriggered !== "Never");
  renderNotifications();
  renderActivity();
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
}

function renderActivity() {
  const list = document.querySelector("#activity-list");
  list.innerHTML = [...rules].reverse().map((rule) => {
    const state = rule.status === "active" ? "active" : "paused";
    return `<article class="activity-item"><span class="activity-mark ${state}">${state === "active" ? "✓" : "Ⅱ"}</span><div><strong>${escapeHtml(rule.name)}</strong><span>${escapeHtml(formatRuleCondition(rule))} · ${escapeHtml(state)}</span></div><small>${escapeHtml(rule.lastTriggered || "No recent event")}</small></article>`;
  }).join("") || '<p class="dialog-empty">No activity yet.</p>';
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
  const alerts = rules.filter((rule) => rule.status === "active" && rule.lastTriggered !== "Never");
  list.innerHTML = alerts.map((rule) => `<article class="notification-item"><strong>${escapeHtml(rule.name)}</strong><span>${escapeHtml(formatRuleCondition(rule))}</span><small>${escapeHtml(rule.lastTriggered)}</small></article>`).join("")
    || '<p class="dialog-empty">No recent active alerts.</p>';
}

function renderSummary(summary) {
  const fields = ["devicesOnline", "devicesTotal", "eventsToday", "rulesTriggered", "responseTimeMs"];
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
  document.querySelector("#summary-response").textContent = summary.responseTimeMs;
}

function normalizeDevices(payload) {
  if (!payload || !Array.isArray(payload.items)) throw new Error("devices API returned an invalid response");
  return payload.items.map((item) => {
    if (!item || typeof item.id !== "string" || typeof item.name !== "string" || !Number.isFinite(item.reading)
      || typeof item.unit !== "string" || typeof item.status !== "string" || typeof item.lastSeen !== "string") {
      throw new Error("devices API returned an invalid device");
    }
    const fallback = fallbackDevices.find((device) => device.id === item.id);
    const status = item.status.toLowerCase();
    return {
      id: item.id,
      name: item.name,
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
      || !Array.isArray(payload.values) || payload.values.length < 2
      || payload.values.some((value) => !Number.isFinite(value))) {
      throw new Error("telemetry API returned an invalid response");
    }
    if (requestId !== telemetryRequestId) return;
    telemetryData = payload;
    renderChart();
    source.textContent = "API sample data · Loaded just now";
  } catch {
    if (requestId !== telemetryRequestId) return;
    telemetryData = null;
    renderChart();
    source.textContent = "Built-in chart fallback · API unavailable";
  }
}

async function loadDashboardData() {
  let usingFallback = false;
  const [summaryResult, devicesResult, rulesResult] = await Promise.allSettled([
    fetchJson("/api/summary"),
    fetchJson("/api/devices"),
    fetchJson("/api/rules"),
  ]);

  if (summaryResult.status === "fulfilled") {
    try {
      renderSummary(summaryResult.value);
    } catch {
      renderSummary(fallbackSummary);
      usingFallback = true;
    }
  } else {
    renderSummary(fallbackSummary);
    usingFallback = true;
  }

  if (devicesResult.status === "fulfilled") {
    try {
      devices = normalizeDevices(devicesResult.value);
    } catch {
      devices = fallbackDevices;
      usingFallback = true;
    }
  } else {
    devices = fallbackDevices;
    usingFallback = true;
  }

  if (rulesResult.status === "fulfilled" && Array.isArray(rulesResult.value.items)) {
    rules = rulesResult.value.items;
  } else {
    rules = fallbackRules;
    usingFallback = true;
  }

  renderDevices(document.querySelector("#device-search").value.trim());
  renderRules();
  document.querySelector("#dashboard-data-source").textContent = usingFallback
    ? "Built-in sample fallback · API unavailable"
    : "API sample data · Loaded just now";
}

async function submitDevice(event) {
  event.preventDefault();
  const payload = {
    name: document.querySelector("#device-name").value,
    metric: document.querySelector("#device-metric").value,
    reading: Number(document.querySelector("#device-reading").value),
  };
  try {
    await fetchJson("/api/devices", { method: "POST", body: JSON.stringify(payload) });
    document.querySelector("#device-dialog").close();
    document.querySelector("#device-form").reset();
    devicePage = 0;
    await loadDashboardData();
    showToast("Simulated device added to this preview session.");
  } catch (error) {
    showToast(error.message || "Could not add the sample device.");
  }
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
  if (location) payload.location = location;
  try {
    await fetchJson("/api/rules/validate", { method: "POST", body: JSON.stringify(payload) });
    await fetchJson("/api/rules", { method: "POST", body: JSON.stringify(payload) });
    document.querySelector("#rules-dialog").close();
    document.querySelector("#rule-form").reset();
    await loadDashboardData();
    showToast("Sample rule added. It will reset when the preview server restarts.");
  } catch (error) {
    showToast(error.message || "Could not add the sample rule.");
  }
}

function cycleDeviceFilter() {
  const filters = ["all", "online", "warning", "offline"];
  selectedDeviceStatus = filters[(filters.indexOf(selectedDeviceStatus) + 1) % filters.length];
  const labels = { all: "All status", online: "Online", warning: "Warning", offline: "Offline" };
  const button = document.querySelector("#device-filter");
  document.querySelector("#device-filter-label").textContent = labels[selectedDeviceStatus];
  button.setAttribute("aria-label", `Filter devices by status: ${labels[selectedDeviceStatus]}. Click to change filter.`);
  devicePage = 0;
  renderDevices(document.querySelector("#device-search").value.trim());
}

function showDialog(selector) {
  const dialog = document.querySelector(selector);
  if (!dialog.open) dialog.showModal();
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
    ? telemetryData.values
    : metric.values[selectedRange];
  const min = metric.min;
  const max = metric.max;
  const width = 840;
  const height = 204;
  const points = values.map((value, index) => [index * width / (values.length - 1), 12 + (max - value) / (max - min) * (height - 12)]);
  const path = linePath(points);
  document.querySelector("#chart-line").setAttribute("d", path);
  document.querySelector("#chart-area-fill").setAttribute("d", `${path} L ${width} ${height} L 0 ${height} Z`);
  document.querySelector("#chart-points").innerHTML = points.map(([x, y], index) => index === points.length - 1 ? `<circle class="chart-point" cx="${x}" cy="${y}" r="4.5"/>` : "").join("");
  document.querySelector("#chart-legend-label").textContent = metric.label;
  document.querySelector("#y-axis").innerHTML = metric.ticks.map((tick) => `<span>${tick}</span>`).join("");
  const intervals = selectedRange === "1H" ? ["13:00", "13:10", "13:20", "13:30", "13:40", "13:50", "14:00"]
    : selectedRange === "24H" ? ["00:00", "04:00", "08:00", "12:00", "16:00", "20:00", "Now"]
    : ["08:00", "09:00", "10:00", "11:00", "12:00", "13:00", "14:00"];
  document.querySelector("#x-axis").innerHTML = intervals.map((label) => `<span>${label}</span>`).join("");
  document.querySelector("#telemetry-chart").setAttribute("aria-label", `Illustrative ${metric.label.toLowerCase()} readings for ${selectedRange}`);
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
document.querySelector("#add-device").addEventListener("click", () => showDialog("#device-dialog"));
document.querySelector("#device-form").addEventListener("submit", submitDevice);
document.querySelector("#add-rule").addEventListener("click", () => showDialog("#rules-dialog"));
document.querySelector("#rule-form").addEventListener("submit", submitRule);
document.querySelector("#rule-metric").addEventListener("change", (event) => {
  document.querySelector("#rule-unit").textContent = metricUnits[event.target.value];
});
document.querySelector("#device-filter").addEventListener("click", cycleDeviceFilter);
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
    document.querySelector("#device-filter-label").textContent = "All status";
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
  document.querySelectorAll(".nav-item[data-section]").forEach((link) => {
    link.classList.remove("is-active");
    link.removeAttribute("aria-current");
  });
  event.currentTarget.classList.add("is-active");
  showDialog("#settings-dialog");
});
document.querySelector("#refresh-dashboard").addEventListener("click", async () => {
  document.querySelector("#settings-data-state").textContent = "Refreshing sample data…";
  await loadDashboardData();
  document.querySelector("#settings-data-state").textContent = "Dashboard data refreshed just now.";
});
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
