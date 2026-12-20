"use strict";

const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");

const FRONTEND_DIR = path.resolve(__dirname, "..", "frontend");
const PORT = Number(process.env.PORT) || 4173;
const MAX_JSON_BODY_BYTES = 8 * 1024;
const STORE_FILE = path.resolve(process.env.NEXUSFLOW_DATA_FILE || path.join(__dirname, "data", "store.json"));

const ruleMetricUnits = Object.freeze({
  temperature: "°C",
  humidity: "%",
  flow: "L/min",
  pressure: "kPa",
});
const ruleOperators = new Set([">", ">=", "<", "<="]);
const ruleSeverities = new Set(["info", "warning", "critical"]);
const ruleStatuses = new Set(["active", "paused"]);

const devices = [
  { id: "SNS-0482", name: "Cold Room Sensor 04", reading: 6.8, unit: "°C", metric: "temperature", status: "online", lastSeen: "Just now" },
  { id: "SNS-0317", name: "Greenhouse Humidity", reading: 68.2, unit: "%", metric: "humidity", status: "online", lastSeen: "12 sec ago" },
  { id: "ACT-0209", name: "Water Pump 02", reading: 14.6, unit: "L/min", metric: "flow", status: "warning", lastSeen: "28 sec ago" },
  { id: "SNS-0104", name: "Ambient Pressure 01", reading: 101.3, unit: "kPa", metric: "pressure", status: "offline", lastSeen: "18 min ago" },
];

const rules = [
  { id: "rule-cold-room-temp", name: "Cold room temperature high", metric: "temperature", operator: ">", threshold: 6.5, unit: "°C", severity: "critical", status: "active", location: "Storage A", matchingDeviceIds: [] },
  { id: "rule-greenhouse-humidity", name: "Humidity threshold reached", metric: "humidity", operator: ">", threshold: 65, unit: "%", severity: "warning", status: "active", location: "Greenhouse", matchingDeviceIds: [] },
  { id: "rule-pump-flow", name: "Flow rate below target", metric: "flow", operator: "<", threshold: 15, unit: "L/min", severity: "warning", status: "active", location: "Pump 02", matchingDeviceIds: [] },
];
const activity = [];
const readings = [];
const settings = { workspaceName: "NexusFlow", refreshIntervalSeconds: 30 };
let eventSequence = 1;
let readingSequence = 1;
let persistenceQueue = Promise.resolve();

const telemetry = {
  temperature: {
    unit: "°C",
    ranges: {
      "1H": [21, 22, 20, 23, 24, 22, 25],
      "6H": [20, 22, 21, 25, 23, 26, 24, 27, 25, 28, 26, 29, 27],
      "24H": [18, 19, 21, 20, 22, 24, 23, 21, 25, 27, 24, 28, 26],
    },
  },
  humidity: {
    unit: "%",
    ranges: {
      "1H": [53, 55, 52, 59, 57, 61, 58],
      "6H": [44, 49, 47, 53, 50, 58, 55, 63, 59, 68, 65, 72, 68],
      "24H": [38, 42, 48, 45, 52, 57, 54, 50, 60, 66, 61, 74, 69],
    },
  },
  flow: {
    unit: "L/min",
    ranges: {
      "1H": [14.2, 14.4, 14.1, 14.8, 14.6, 14.9, 14.6],
      "6H": [13.8, 14.1, 13.9, 14.5, 14.2, 14.8, 14.3, 15.1, 14.9, 15.4, 14.8, 15.2, 14.6],
      "24H": [12.8, 13.1, 13.5, 13.2, 13.8, 14.1, 13.9, 14.4, 14.8, 14.5, 15.1, 14.9, 14.6],
    },
  },
  pressure: {
    unit: "kPa",
    ranges: {
      "1H": [101.1, 101.2, 101.25, 101.18, 101.3, 101.28, 101.4],
      "6H": [100.8, 101, 100.95, 101.1, 101.05, 101.22, 101.18, 101.3, 101.26, 101.42, 101.35, 101.5, 101.4],
      "24H": [100.4, 100.55, 100.8, 100.7, 100.9, 101.05, 101.1, 100.95, 101.2, 101.35, 101.25, 101.55, 101.4],
    },
  },
};

function storeSnapshot() {
  return { devices, rules, activity, readings, settings, eventSequence, readingSequence };
}

function recordReading(device, source) {
  const entry = { id: `reading-${readingSequence++}`, deviceId: device.id, deviceName: device.name,
    metric: device.metric, unit: device.unit, value: device.reading, createdAt: new Date().toISOString(), source };
  readings.push(entry);
  if (readings.length > 10000) readings.splice(0, readings.length - 10000);
  return entry;
}

function persistStore() {
  persistenceQueue = persistenceQueue.then(async () => {
    await fs.mkdir(path.dirname(STORE_FILE), { recursive: true });
    const temporaryFile = `${STORE_FILE}.tmp`;
    await fs.writeFile(temporaryFile, JSON.stringify(storeSnapshot(), null, 2), "utf8");
    await fs.rename(temporaryFile, STORE_FILE);
  });
  return persistenceQueue;
}

async function initializeStore() {
  try {
    const stored = JSON.parse(await fs.readFile(STORE_FILE, "utf8"));
    if (!Array.isArray(stored.devices) || !Array.isArray(stored.rules) || !Array.isArray(stored.activity)) {
      throw new Error("data file does not contain a valid devices, rules, and activity store");
    }
    devices.splice(0, devices.length, ...stored.devices);
    rules.splice(0, rules.length, ...stored.rules);
    activity.splice(0, activity.length, ...stored.activity);
    if (Array.isArray(stored.readings)) {
      readings.splice(0, readings.length, ...stored.readings);
      readingSequence = Number.isSafeInteger(stored.readingSequence) ? stored.readingSequence : 1;
    } else {
      for (const device of devices) recordReading(device, "imported");
    }
    if (stored.settings && typeof stored.settings === "object") Object.assign(settings, stored.settings);
    eventSequence = Number.isSafeInteger(stored.eventSequence) ? stored.eventSequence : 1;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    for (const device of devices) recordReading(device, "sample");
    await persistStore();
  }
  evaluateRules();
  await persistStore();
}

function recordActivity(type, title, message, severity = "info") {
  activity.unshift({
    id: `event-${eventSequence++}`,
    type,
    title,
    message,
    severity,
    createdAt: new Date().toISOString(),
    read: false,
  });
  if (activity.length > 200) activity.length = 200;
}

function nextId(prefix, collection) {
  const max = collection.reduce((highest, item) => {
    const match = item.id.match(new RegExp(`^${prefix}-(\\d+)$`));
    return match ? Math.max(highest, Number(match[1])) : highest;
  }, 0);
  return `${prefix}-${String(max + 1).padStart(4, "0")}`;
}

function ruleMatches(rule, reading) {
  return rule.operator === ">" ? reading > rule.threshold
    : rule.operator === ">=" ? reading >= rule.threshold
      : rule.operator === "<" ? reading < rule.threshold
        : reading <= rule.threshold;
}

function evaluateRules() {
  for (const rule of rules) {
    const matching = rule.status === "active"
      ? devices.filter((device) => device.metric === rule.metric && device.status !== "offline" && ruleMatches(rule, device.reading))
      : [];
    const previous = new Set(rule.matchingDeviceIds || []);
    const matchingIds = matching.map((device) => device.id);
    for (const device of matching) {
      if (!previous.has(device.id)) {
        recordActivity("rule.triggered", rule.name, `${device.name}: ${device.reading} ${device.unit} ${rule.operator} ${rule.threshold} ${rule.unit}`, rule.severity);
        rule.lastTriggered = new Date().toISOString();
      }
    }
    rule.matchingDeviceIds = matchingIds;
  }
}

function sendJson(response, statusCode, payload) {
  const body = JSON.stringify(payload, null, 2);
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  response.end(body);
}

function sendError(response, statusCode, code, message) {
  sendJson(response, statusCode, {
    error: { code, message },
    sample: true,
  });
}

function getSummary() {
  const today = new Date().toISOString().slice(0, 10);
  const todaysActivity = activity.filter((event) => event.createdAt.startsWith(today));
  return {
    devicesOnline: devices.filter((device) => device.status !== "offline").length,
    devicesTotal: devices.length,
    eventsToday: todaysActivity.length,
    rulesTriggered: todaysActivity.filter((event) => event.type === "rule.triggered").length,
    refreshIntervalSeconds: settings.refreshIntervalSeconds,
    sample: true,
  };
}

function validateRule(input) {
  const errors = [];
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { errors: [{ field: "body", message: "must be a JSON object" }] };
  }

  const allowedFields = new Set(["name", "metric", "operator", "threshold", "unit", "severity", "status", "location"]);
  for (const field of Object.keys(input)) {
    if (!allowedFields.has(field)) errors.push({ field, message: "is not supported" });
  }

  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (!name || name.length > 80) errors.push({ field: "name", message: "must contain 1 to 80 characters" });

  if (typeof input.metric !== "string" || !Object.hasOwn(ruleMetricUnits, input.metric)) {
    errors.push({ field: "metric", message: "must be temperature, humidity, flow, or pressure" });
  }
  if (typeof input.operator !== "string" || !ruleOperators.has(input.operator)) {
    errors.push({ field: "operator", message: "must be >, >=, <, or <=" });
  }
  if (typeof input.threshold !== "number" || !Number.isFinite(input.threshold)) {
    errors.push({ field: "threshold", message: "must be a finite number" });
  }
  if (typeof input.metric === "string" && Object.hasOwn(ruleMetricUnits, input.metric)
    && input.unit !== ruleMetricUnits[input.metric]) {
    errors.push({ field: "unit", message: `must be ${ruleMetricUnits[input.metric]} for ${input.metric}` });
  }
  if (typeof input.severity !== "string" || !ruleSeverities.has(input.severity)) {
    errors.push({ field: "severity", message: "must be info, warning, or critical" });
  }
  if (input.status !== undefined && (typeof input.status !== "string" || !ruleStatuses.has(input.status))) {
    errors.push({ field: "status", message: "must be active or paused" });
  }
  if (input.location !== undefined && (typeof input.location !== "string" || !input.location.trim() || input.location.trim().length > 80)) {
    errors.push({ field: "location", message: "must contain 1 to 80 characters when provided" });
  }

  if (errors.length) return { errors };
  return {
    rule: {
      name,
      metric: input.metric,
      operator: input.operator,
      threshold: input.threshold,
      unit: input.unit,
      severity: input.severity,
      status: input.status || "active",
      ...(input.location === undefined ? {} : { location: input.location.trim() }),
    },
    errors: [],
  };
}

async function readJsonBody(request, response) {
  const mediaType = (request.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
  if (mediaType !== "application/json") {
    return sendError(response, 415, "unsupported_media_type", "Content-Type must be application/json");
  }

  const chunks = [];
  let byteLength = 0;
  let tooLarge = false;
  for await (const chunk of request) {
    byteLength += chunk.length;
    if (byteLength > MAX_JSON_BODY_BYTES) {
      tooLarge = true;
    } else {
      chunks.push(chunk);
    }
  }
  if (tooLarge) return sendError(response, 413, "payload_too_large", "JSON request body must be 8 KB or smaller");
  if (byteLength === 0) return sendError(response, 400, "empty_body", "request body must contain JSON");

  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return sendError(response, 400, "malformed_json", "request body must be valid JSON");
  }
}

async function validateRuleRequest(request, response) {
  const input = await readJsonBody(request, response);
  if (input === undefined) return;

  const result = validateRule(input);
  if (result.errors.length) {
    return sendJson(response, 422, {
      error: { code: "invalid_rule", message: "rule failed validation", fields: result.errors },
      sample: true,
    });
  }
  return sendJson(response, 200, { valid: true, rule: result.rule, sample: true });
}

function validateDevice(input) {
  const errors = [];
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { errors: [{ field: "body", message: "must be a JSON object" }] };
  }
  for (const field of Object.keys(input)) {
    if (!["name", "metric", "reading"].includes(field)) errors.push({ field, message: "is not supported" });
  }
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (!name || name.length > 50) errors.push({ field: "name", message: "must contain 1 to 50 characters" });
  if (typeof input.metric !== "string" || !Object.hasOwn(ruleMetricUnits, input.metric)) {
    errors.push({ field: "metric", message: "must be temperature, humidity, flow, or pressure" });
  }
  if (typeof input.reading !== "number" || !Number.isFinite(input.reading)) {
    errors.push({ field: "reading", message: "must be a finite number" });
  }
  if (errors.length) return { errors };
  return { name, metric: input.metric, reading: input.reading, unit: ruleMetricUnits[input.metric], errors: [] };
}

async function createDeviceRequest(request, response) {
  const input = await readJsonBody(request, response);
  if (input === undefined) return;
  const result = validateDevice(input);
  if (result.errors.length) {
    return sendJson(response, 422, { error: { code: "invalid_device", message: "device failed validation", fields: result.errors }, sample: true });
  }
  const device = {
    id: nextId("SIM", devices),
    name: result.name,
    reading: result.reading,
    unit: result.unit,
    metric: result.metric,
    status: "online",
    lastSeen: "Just now",
  };
  devices.push(device);
  recordReading(device, "manual");
  recordActivity("device.created", "Device added", `${device.name} was added to the workspace.`);
  evaluateRules();
  await persistStore();
  return sendJson(response, 201, { device, sample: true });
}

async function createRuleRequest(request, response) {
  const input = await readJsonBody(request, response);
  if (input === undefined) return;
  const result = validateRule(input);
  if (result.errors.length) {
    return sendJson(response, 422, { error: { code: "invalid_rule", message: "rule failed validation", fields: result.errors }, sample: true });
  }
  const rule = { id: nextId("rule-custom", rules), ...result.rule, matchingDeviceIds: [] };
  rules.push(rule);
  recordActivity("rule.created", "Rule created", `${rule.name} is ${rule.status}.`);
  evaluateRules();
  await persistStore();
  return sendJson(response, 201, { rule: presentRule(rule), sample: true });
}

async function updateRuleRequest(request, response, id) {
  const input = await readJsonBody(request, response);
  if (input === undefined) return;
  const rule = rules.find((item) => item.id === id);
  if (!rule) return sendError(response, 404, "rule_not_found", "rule was not found");
  const allowed = new Set(["name", "metric", "operator", "threshold", "unit", "severity", "status", "location"]);
  const invalid = !input || typeof input !== "object" || Array.isArray(input)
    ? [{ field: "body", message: "must be a JSON object" }]
    : Object.keys(input).filter((field) => !allowed.has(field)).map((field) => ({ field, message: "is not supported" }));
  if (!invalid.length && Object.keys(input).length === 0) invalid.push({ field: "body", message: "must include at least one field to update" });
  if (invalid.length) return sendJson(response, 422, { error: { code: "invalid_rule", message: "rule update contains invalid fields", fields: invalid }, sample: true });
  const value = (field) => Object.hasOwn(input, field) ? input[field] : rule[field];
  const candidate = {
    name: value("name"), metric: value("metric"), operator: value("operator"), threshold: value("threshold"),
    unit: value("unit"), severity: value("severity"), status: value("status"),
  };
  const location = Object.hasOwn(input, "location") ? input.location : rule.location;
  if (location !== undefined && location !== "") candidate.location = location;
  const result = validateRule(candidate);
  if (result.errors.length) return sendJson(response, 422, { error: { code: "invalid_rule", message: "rule failed validation", fields: result.errors }, sample: true });
  const wasChanged = Object.keys(input).some((field) => input[field] !== rule[field]);
  if (wasChanged) recordActivity("rule.updated", "Rule updated", `${rule.name} was updated.`);
  const shouldRecheck = ["metric", "operator", "threshold", "status"].some((field) => Object.hasOwn(input, field) && input[field] !== rule[field]);
  const matchingDeviceIds = shouldRecheck ? [] : rule.matchingDeviceIds || [];
  if (Object.hasOwn(input, "location") && input.location === "") delete rule.location;
  Object.assign(rule, result.rule, { matchingDeviceIds });
  evaluateRules();
  await persistStore();
  return sendJson(response, 200, { rule: presentRule(rule), sample: true });
}

function presentRule(rule) {
  const triggered = rule.lastTriggered ? new Date(rule.lastTriggered) : null;
  const elapsedMinutes = triggered ? Math.max(0, Math.floor((Date.now() - triggered.getTime()) / 60_000)) : null;
  const lastTriggered = elapsedMinutes === null ? "Never" : elapsedMinutes < 1 ? "Just now" : `${elapsedMinutes}m ago`;
  const { matchingDeviceIds, ...publicRule } = rule;
  return { ...publicRule, lastTriggered };
}

async function updateDeviceRequest(request, response, id) {
  const input = await readJsonBody(request, response);
  if (input === undefined) return;
  const device = devices.find((item) => item.id === id);
  if (!device) return sendError(response, 404, "device_not_found", "device was not found");
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return sendError(response, 422, "invalid_device", "device update must be a JSON object");
  }
  const fields = new Set(["name", "metric", "reading", "status"]);
  const unsupported = Object.keys(input).filter((key) => !fields.has(key));
  if (unsupported.length) return sendJson(response, 422, { error: { code: "invalid_device", message: "device update contains unsupported fields", fields: unsupported.map((field) => ({ field, message: "is not supported" })) }, sample: true });
  const fieldValue = (field) => Object.hasOwn(input, field) ? input[field] : device[field];
  const candidate = { name: fieldValue("name"), metric: fieldValue("metric"), reading: fieldValue("reading") };
  const result = validateDevice(candidate);
  if (result.errors.length) return sendJson(response, 422, { error: { code: "invalid_device", message: "device failed validation", fields: result.errors }, sample: true });
  const statuses = new Set(["online", "warning", "offline"]);
  if (input.status !== undefined && !statuses.has(input.status)) {
    return sendJson(response, 422, { error: { code: "invalid_device", message: "device status must be online, warning, or offline", fields: [{ field: "status", message: "must be online, warning, or offline" }] }, sample: true });
  }
  const { errors, ...validFields } = result;
  Object.assign(device, validFields, { status: input.status ?? device.status, lastSeen: "Just now" });
  if (Object.hasOwn(input, "reading") || Object.hasOwn(input, "metric")) recordReading(device, "manual");
  recordActivity("device.updated", "Device updated", `${device.name} was updated.`);
  evaluateRules();
  await persistStore();
  return sendJson(response, 200, { device, sample: true });
}

async function deleteDeviceRequest(response, id) {
  const index = devices.findIndex((device) => device.id === id);
  if (index < 0) return sendError(response, 404, "device_not_found", "device was not found");
  const [device] = devices.splice(index, 1);
  recordActivity("device.deleted", "Device removed", `${device.name} was removed from the workspace.`);
  evaluateRules();
  await persistStore();
  return sendJson(response, 200, { deleted: device.id, sample: true });
}

async function deleteRuleRequest(response, id) {
  const index = rules.findIndex((rule) => rule.id === id);
  if (index < 0) return sendError(response, 404, "rule_not_found", "rule was not found");
  const [rule] = rules.splice(index, 1);
  recordActivity("rule.deleted", "Rule deleted", `${rule.name} was removed.`);
  await persistStore();
  return sendJson(response, 200, { deleted: rule.id, sample: true });
}

async function simulateReadings(response) {
  for (const device of devices) {
    if (device.status === "offline") continue;
    const variation = device.metric === "temperature" ? 0.8
      : device.metric === "humidity" ? 3
        : device.metric === "flow" ? 1.2 : 0.12;
    const nextReading = device.reading + (Math.random() - 0.5) * variation;
    device.reading = Number(nextReading.toFixed(device.metric === "pressure" ? 2 : 1));
    device.lastSeen = "Just now";
    recordReading(device, "simulated");
  }
  recordActivity("simulation.tick", "Readings refreshed", `${devices.filter((device) => device.status !== "offline").length} simulated devices reported new readings.`);
  evaluateRules();
  await persistStore();
  return sendJson(response, 200, { items: devices, sample: true });
}

function resolveFrontendFile(urlPath) {
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(urlPath);
  } catch {
    return null;
  }

  const relativePath = decodedPath === "/" ? "index.html" : decodedPath.replace(/^\/+/, "");
  const resolvedPath = path.resolve(FRONTEND_DIR, relativePath);
  if (resolvedPath !== FRONTEND_DIR && !resolvedPath.startsWith(`${FRONTEND_DIR}${path.sep}`)) {
    return null;
  }
  return resolvedPath;
}

function sendTelemetry(response, url) {
  const allowedParameters = new Set(["metric", "range"]);
  for (const key of url.searchParams.keys()) {
    if (!allowedParameters.has(key)) {
      return sendError(response, 400, "invalid_query", `unsupported query parameter: ${key}`);
    }
    if (url.searchParams.getAll(key).length > 1) {
      return sendError(response, 400, "invalid_query", `query parameter may only appear once: ${key}`);
    }
  }

  const metricValue = url.searchParams.get("metric");
  const rangeValue = url.searchParams.get("range");
  const metric = metricValue === null ? "temperature" : metricValue;
  const range = rangeValue === null ? "6H" : rangeValue;
  if (!Object.hasOwn(telemetry, metric)) {
    return sendError(response, 400, "invalid_metric", "metric must be temperature, humidity, flow, or pressure");
  }
  const metricData = telemetry[metric];
  if (!Object.hasOwn(metricData.ranges, range)) {
    return sendError(response, 400, "invalid_range", "range must be 1H, 6H, or 24H");
  }
  const hours = { "1H": 1, "6H": 6, "24H": 24 }[range];
  const entries = readings.filter((entry) => entry.metric === metric && Date.parse(entry.createdAt) >= Date.now() - hours * 3600000);
  return sendJson(response, 200, { metric, range, unit: metricData.unit, values: entries.map((entry) => entry.value),
    entries, currentReading: entries.at(-1)?.value ?? null, sample: false });
}

async function submitReading(request, response) {
  const input = await readJsonBody(request, response);
  if (input === undefined) return;
  if (!input || typeof input !== "object" || Array.isArray(input)) return sendError(response, 422, "invalid_reading", "Reading must be a JSON object");
  const { deviceId, name, metric, value } = input;
  if (Object.keys(input).some((key) => !["deviceId", "name", "metric", "value"].includes(key))) return sendError(response, 422, "invalid_reading", "Unsupported reading fields");
  let device = deviceId ? devices.find((item) => item.id === deviceId) : null;
  if (deviceId && !device) return sendError(response, 404, "device_not_found", "Device was not found");
  const result = validateDevice({ name: device?.name ?? name, metric: device?.metric ?? metric, reading: value });
  if (result.errors.length) return sendJson(response, 422, { error: { code: "invalid_reading", message: "Check the device name, metric and reading", fields: result.errors } });
  if (!device) device = devices.find((item) => item.name.toLowerCase() === result.name.toLowerCase() && item.metric === result.metric);
  if (!device) {
    const { errors, ...fields } = result;
    device = { id: nextId("WEB", devices), ...fields, status: "online", lastSeen: "Just now" };
    devices.push(device);
    recordActivity("device.created", "Device registered", `${device.name} was registered through the submission form.`);
  } else {
    device.reading = result.reading;
    device.status = "online";
    device.lastSeen = "Just now";
  }
  const entry = recordReading(device, "submitted");
  recordActivity("reading.submitted", "Reading received", `${device.name}: ${device.reading} ${device.unit}`);
  evaluateRules();
  await persistStore();
  return sendJson(response, 201, { reading: entry, device });
}

async function serveFrontend(response, pathname) {
  const filePath = resolveFrontendFile(pathname);
  if (!filePath) return sendError(response, 403, "forbidden_path", "path is not available");

  try {
    const body = await fs.readFile(filePath);
    const extension = path.extname(filePath).toLowerCase();
    const contentType = {
      ".css": "text/css; charset=utf-8",
      ".html": "text/html; charset=utf-8",
      ".js": "text/javascript; charset=utf-8",
      ".svg": "image/svg+xml",
    }[extension] || "application/octet-stream";

    response.writeHead(200, {
      "Content-Type": contentType,
      "Content-Length": body.length,
      "X-Content-Type-Options": "nosniff",
    });
    response.end(body);
  } catch (error) {
    if (error.code === "ENOENT" || error.code === "EISDIR") {
      return sendError(response, 404, "not_found", "file not found");
    }
    console.error("Unable to serve frontend file:", error.message);
    return sendError(response, 500, "internal_error", "unable to serve file");
  }
}

const server = http.createServer(async (request, response) => {
  let url;
  try {
    url = new URL(request.url || "/", `http://${request.headers.host || "localhost"}`);
  } catch {
    return sendError(response, 400, "invalid_url", "invalid request URL");
  }

  if (url.pathname === "/api/readings") {
    if (url.search) return sendError(response, 400, "invalid_query", "This endpoint does not accept query parameters");
    if (request.method === "POST") return submitReading(request, response);
    if (request.method === "GET") return sendJson(response, 200, { items: [...readings].reverse() });
    response.setHeader("Allow", "GET, POST");
    return sendError(response, 405, "method_not_allowed", "Use GET or POST for readings");
  }

  if (url.pathname === "/api/rules/validate") {
    if (request.method !== "POST") {
      response.setHeader("Allow", "POST");
      return sendError(response, 405, "method_not_allowed", "use POST to validate a rule");
    }
    if (url.search) return sendError(response, 400, "invalid_query", "this endpoint does not accept query parameters");
    return validateRuleRequest(request, response);
  }
  if (url.pathname === "/api/devices" && request.method === "POST") {
    if (url.search) return sendError(response, 400, "invalid_query", "this endpoint does not accept query parameters");
    return createDeviceRequest(request, response);
  }
  if (url.pathname === "/api/simulation/tick") {
    if (request.method !== "POST") { response.setHeader("Allow", "POST"); return sendError(response, 405, "method_not_allowed", "use POST to generate simulated readings"); }
    if (url.search) return sendError(response, 400, "invalid_query", "this endpoint does not accept query parameters");
    return simulateReadings(response);
  }
  if (url.pathname === "/api/notifications/read") {
    if (request.method !== "POST") { response.setHeader("Allow", "POST"); return sendError(response, 405, "method_not_allowed", "use POST to mark notifications as read"); }
    for (const event of activity) event.read = true;
    await persistStore();
    return sendJson(response, 200, { updated: activity.length, sample: true });
  }
  const deviceMatch = url.pathname.match(/^\/api\/devices\/([^/]+)$/);
  if (deviceMatch) {
    let id;
    try { id = decodeURIComponent(deviceMatch[1]); } catch { return sendError(response, 400, "invalid_url", "device id is not valid URL encoding"); }
    if (url.search) return sendError(response, 400, "invalid_query", "this endpoint does not accept query parameters");
    if (request.method === "PATCH") return updateDeviceRequest(request, response, id);
    if (request.method === "DELETE") return deleteDeviceRequest(response, id);
    response.setHeader("Allow", "PATCH, DELETE");
    return sendError(response, 405, "method_not_allowed", "use PATCH or DELETE on a device");
  }
  if (url.pathname === "/api/devices" && request.method !== "GET") {
    response.setHeader("Allow", "GET, POST");
    return sendError(response, 405, "method_not_allowed", "use GET or POST on this endpoint");
  }
  if (url.pathname === "/api/rules" && request.method === "POST") {
    if (url.search) return sendError(response, 400, "invalid_query", "this endpoint does not accept query parameters");
    return createRuleRequest(request, response);
  }
  const ruleStatusMatch = url.pathname.match(/^\/api\/rules\/([^/]+)$/);
  if (ruleStatusMatch) {
    if (url.search) return sendError(response, 400, "invalid_query", "this endpoint does not accept query parameters");
    let ruleId;
    try {
      ruleId = decodeURIComponent(ruleStatusMatch[1]);
    } catch {
      return sendError(response, 400, "invalid_url", "rule id is not valid URL encoding");
    }
    if (request.method === "PATCH") return updateRuleRequest(request, response, ruleId);
    if (request.method === "DELETE") return deleteRuleRequest(response, ruleId);
    response.setHeader("Allow", "PATCH, DELETE");
    return sendError(response, 405, "method_not_allowed", "use PATCH or DELETE on a rule");
  }
  if (url.pathname === "/api/rules" && request.method !== "GET") {
    response.setHeader("Allow", "GET, POST");
    return sendError(response, 405, "method_not_allowed", "use GET or POST on this endpoint");
  }
  if (url.pathname === "/api/activity" || url.pathname === "/api/notifications") {
    if (url.search) return sendError(response, 400, "invalid_query", "this endpoint does not accept query parameters");
    if (request.method !== "GET") { response.setHeader("Allow", "GET"); return sendError(response, 405, "method_not_allowed", "use GET on this endpoint"); }
    const events = url.pathname === "/api/notifications" ? activity.filter((event) => event.type === "rule.triggered") : activity;
    return sendJson(response, 200, { items: events, sample: true });
  }
  if (url.pathname === "/api/settings") {
    if (url.search) return sendError(response, 400, "invalid_query", "this endpoint does not accept query parameters");
    if (request.method === "GET") return sendJson(response, 200, { ...settings, sample: true });
    if (request.method !== "PATCH") { response.setHeader("Allow", "GET, PATCH"); return sendError(response, 405, "method_not_allowed", "use GET or PATCH on workspace settings"); }
    const input = await readJsonBody(request, response);
    if (input === undefined) return;
    const allowed = new Set(["workspaceName", "refreshIntervalSeconds"]);
    const invalid = !input || typeof input !== "object" || Array.isArray(input)
      ? [{ field: "body", message: "must be a JSON object" }]
      : Object.keys(input).filter((key) => !allowed.has(key)).map((field) => ({ field, message: "is not supported" }));
    if (input && typeof input === "object" && !Array.isArray(input)) {
      if (input.workspaceName !== undefined && (typeof input.workspaceName !== "string" || !input.workspaceName.trim() || input.workspaceName.trim().length > 50)) invalid.push({ field: "workspaceName", message: "must contain 1 to 50 characters" });
      if (input.refreshIntervalSeconds !== undefined && (![0, 15, 30, 60].includes(input.refreshIntervalSeconds))) invalid.push({ field: "refreshIntervalSeconds", message: "must be 0, 15, 30, or 60 seconds" });
    }
    if (invalid.length) return sendJson(response, 422, { error: { code: "invalid_settings", message: "settings failed validation", fields: invalid }, sample: true });
    if (input.workspaceName !== undefined) settings.workspaceName = input.workspaceName.trim();
    if (input.refreshIntervalSeconds !== undefined) settings.refreshIntervalSeconds = input.refreshIntervalSeconds;
    recordActivity("settings.updated", "Workspace settings updated", "Workspace preferences were saved.");
    await persistStore();
    return sendJson(response, 200, { ...settings, sample: true });
  }
  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
    return sendError(response, 405, "method_not_allowed", "only GET requests are available on this endpoint");
  }

  if (url.pathname === "/api/health") {
    if (url.search) return sendError(response, 400, "invalid_query", "this endpoint does not accept query parameters");
    return sendJson(response, 200, { status: "ok", mode: "local-simulation", sample: true });
  }
  if (url.pathname === "/api/summary") {
    if (url.search) return sendError(response, 400, "invalid_query", "this endpoint does not accept query parameters");
    return sendJson(response, 200, getSummary());
  }
  if (url.pathname === "/api/devices") {
    if (url.search) return sendError(response, 400, "invalid_query", "this endpoint does not accept query parameters");
    return sendJson(response, 200, { items: devices, sample: true });
  }
  if (url.pathname === "/api/rules") {
    if (url.search) return sendError(response, 400, "invalid_query", "this endpoint does not accept query parameters");
    return sendJson(response, 200, { items: rules.map(presentRule), sample: true });
  }
  if (url.pathname === "/api/telemetry") return sendTelemetry(response, url);
  if (url.pathname.startsWith("/api/")) return sendError(response, 404, "route_not_found", "API route not found");

  return serveFrontend(response, url.pathname);
});

initializeStore().then(() => server.listen(PORT, process.env.HOST || "127.0.0.1", () => {
  console.log(`NexusFlow running at http://127.0.0.1:${PORT}`);
  console.log("API: /api/health, /api/summary, /api/devices, /api/telemetry, /api/rules, /api/activity");
  console.log(`Workspace data is saved locally at ${STORE_FILE}`);
})).catch((error) => {
  console.error("NexusFlow could not initialize its local data store:", error.message);
  process.exitCode = 1;
});

server.on("error", (error) => {
  console.error("NexusFlow server failed:", error.message);
  process.exitCode = 1;
});
