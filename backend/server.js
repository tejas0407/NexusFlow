"use strict";

const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");

const FRONTEND_DIR = path.resolve(__dirname, "..", "frontend");
const PORT = Number(process.env.PORT) || 4173;
const MAX_JSON_BODY_BYTES = 8 * 1024;

const ruleMetricUnits = Object.freeze({
  temperature: "°C",
  humidity: "%",
  flow: "L/min",
  pressure: "kPa",
});
const ruleOperators = new Set([">", ">=", "<", "<="]);
const ruleSeverities = new Set(["info", "warning", "critical"]);
const ruleStatuses = new Set(["active", "paused"]);

// Preview fixtures keep the first backend slice usable before a device feed or
// persistent store has been selected with the project mentor.
const devices = [
  { id: "SNS-0482", name: "Cold Room Sensor 04", reading: 6.8, unit: "°C", metric: "temperature", status: "online", lastSeen: "Just now" },
  { id: "SNS-0317", name: "Greenhouse Humidity", reading: 68.2, unit: "%", metric: "humidity", status: "online", lastSeen: "12 sec ago" },
  { id: "ACT-0209", name: "Water Pump 02", reading: 14.6, unit: "L/min", metric: "flow", status: "warning", lastSeen: "28 sec ago" },
  { id: "SNS-0104", name: "Ambient Pressure 01", reading: 101.3, unit: "kPa", metric: "pressure", status: "offline", lastSeen: "18 min ago" },
];

const rules = [
  { id: "rule-cold-room-temp", name: "Cold room temperature high", metric: "temperature", operator: ">", threshold: 8, unit: "°C", severity: "critical", status: "active", location: "Storage A", lastTriggered: "2m ago" },
  { id: "rule-greenhouse-humidity", name: "Humidity threshold reached", metric: "humidity", operator: ">", threshold: 70, unit: "%", severity: "warning", status: "active", location: "Greenhouse", lastTriggered: "18m ago" },
  { id: "rule-pump-flow", name: "Flow rate below target", metric: "flow", operator: "<", threshold: 12, unit: "L/min", severity: "warning", status: "active", location: "Pump 02", lastTriggered: "41m ago" },
];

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
  pressure: {
    unit: "kPa",
    ranges: {
      "1H": [101.1, 101.2, 101.25, 101.18, 101.3, 101.28, 101.4],
      "6H": [100.8, 101, 100.95, 101.1, 101.05, 101.22, 101.18, 101.3, 101.26, 101.42, 101.35, 101.5, 101.4],
      "24H": [100.4, 100.55, 100.8, 100.7, 100.9, 101.05, 101.1, 100.95, 101.2, 101.35, 101.25, 101.55, 101.4],
    },
  },
};

const summaryMetrics = {
  eventsToday: 248,
  responseTimeMs: 84,
};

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
  return {
    devicesOnline: devices.filter((device) => device.status !== "offline").length,
    devicesTotal: devices.length,
    eventsToday: summaryMetrics.eventsToday,
    rulesTriggered: rules.filter((rule) => rule.lastTriggered !== "Never").length,
    responseTimeMs: summaryMetrics.responseTimeMs,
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
  const sequence = devices.filter((device) => device.id.startsWith("SIM-")).length + 1;
  const device = {
    id: `SIM-${String(sequence).padStart(4, "0")}`,
    name: result.name,
    reading: result.reading,
    unit: result.unit,
    metric: result.metric,
    status: "online",
    lastSeen: "Just now",
  };
  devices.push(device);
  return sendJson(response, 201, { device, sample: true });
}

async function createRuleRequest(request, response) {
  const input = await readJsonBody(request, response);
  if (input === undefined) return;
  const result = validateRule(input);
  if (result.errors.length) {
    return sendJson(response, 422, { error: { code: "invalid_rule", message: "rule failed validation", fields: result.errors }, sample: true });
  }
  const sequence = rules.filter((rule) => rule.id.startsWith("rule-custom-")).length + 1;
  const rule = { id: `rule-custom-${sequence}`, ...result.rule, lastTriggered: "Never" };
  rules.push(rule);
  return sendJson(response, 201, { rule, sample: true });
}

async function updateRuleStatusRequest(request, response, id) {
  const input = await readJsonBody(request, response);
  if (input === undefined) return;
  const fields = input && typeof input === "object" && !Array.isArray(input) ? Object.keys(input) : [];
  if (!input || typeof input !== "object" || Array.isArray(input) || fields.length !== 1 || fields[0] !== "status"
    || typeof input.status !== "string" || !ruleStatuses.has(input.status)) {
    return sendJson(response, 422, {
      error: { code: "invalid_rule_status", message: "provide only a status of active or paused", fields: [{ field: "status", message: "must be active or paused" }] },
      sample: true,
    });
  }
  const rule = rules.find((item) => item.id === id);
  if (!rule) return sendError(response, 404, "rule_not_found", "rule was not found");
  rule.status = input.status;
  return sendJson(response, 200, { rule, sample: true });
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
    return sendError(response, 400, "invalid_metric", "metric must be temperature, humidity, or pressure");
  }
  const metricData = telemetry[metric];
  if (!Object.hasOwn(metricData.ranges, range)) {
    return sendError(response, 400, "invalid_range", "range must be 1H, 6H, or 24H");
  }
  const values = metricData.ranges[range];
  return sendJson(response, 200, { metric, range, unit: metricData.unit, values, sample: true });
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
  if (url.pathname === "/api/devices" && !["GET", "POST"].includes(request.method)) {
    response.setHeader("Allow", "GET, POST");
    return sendError(response, 405, "method_not_allowed", "use GET or POST on this endpoint");
  }
  if (url.pathname === "/api/rules" && request.method === "POST") {
    if (url.search) return sendError(response, 400, "invalid_query", "this endpoint does not accept query parameters");
    return createRuleRequest(request, response);
  }
  if (url.pathname === "/api/rules" && !["GET", "POST"].includes(request.method)) {
    response.setHeader("Allow", "GET, POST");
    return sendError(response, 405, "method_not_allowed", "use GET or POST on this endpoint");
  }
  const ruleStatusMatch = url.pathname.match(/^\/api\/rules\/([^/]+)$/);
  if (ruleStatusMatch) {
    if (request.method !== "PATCH") {
      response.setHeader("Allow", "PATCH");
      return sendError(response, 405, "method_not_allowed", "use PATCH to update a rule status");
    }
    if (url.search) return sendError(response, 400, "invalid_query", "this endpoint does not accept query parameters");
    let ruleId;
    try {
      ruleId = decodeURIComponent(ruleStatusMatch[1]);
    } catch {
      return sendError(response, 400, "invalid_url", "rule id is not valid URL encoding");
    }
    return updateRuleStatusRequest(request, response, ruleId);
  }
  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
    return sendError(response, 405, "method_not_allowed", "only GET requests are available on this endpoint");
  }

  if (url.pathname === "/api/health") {
    if (url.search) return sendError(response, 400, "invalid_query", "this endpoint does not accept query parameters");
    return sendJson(response, 200, { status: "ok", mode: "sample-data", sample: true });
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
    return sendJson(response, 200, { items: rules, sample: true });
  }
  if (url.pathname === "/api/telemetry") return sendTelemetry(response, url);
  if (url.pathname.startsWith("/api/")) return sendError(response, 404, "route_not_found", "API route not found");

  return serveFrontend(response, url.pathname);
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`NexusFlow preview server running at http://127.0.0.1:${PORT}`);
  console.log("Preview endpoints: /api/health, /api/summary, /api/devices, /api/telemetry, /api/rules");
  console.log("Demo mutations: POST /api/devices, POST /api/rules/validate, POST /api/rules, PATCH /api/rules/:id");
});

server.on("error", (error) => {
  console.error("NexusFlow preview server failed:", error.message);
  process.exitCode = 1;
});
