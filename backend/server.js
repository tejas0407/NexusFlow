"use strict";

const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");

const FRONTEND_DIR = path.resolve(__dirname, "..", "frontend");
const PORT = Number(process.env.PORT) || 4173;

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

const summary = {
  devicesOnline: 12,
  devicesTotal: 16,
  eventsToday: 248,
  rulesTriggered: 3,
  responseTimeMs: 84,
  sample: true,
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
  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
    return sendError(response, 405, "method_not_allowed", "only GET requests are available in this preview API");
  }

  let url;
  try {
    url = new URL(request.url || "/", `http://${request.headers.host || "localhost"}`);
  } catch {
    return sendError(response, 400, "invalid_url", "invalid request URL");
  }

  if (url.pathname === "/api/health") {
    if (url.search) return sendError(response, 400, "invalid_query", "this endpoint does not accept query parameters");
    return sendJson(response, 200, { status: "ok", mode: "sample-data", sample: true });
  }
  if (url.pathname === "/api/summary") {
    if (url.search) return sendError(response, 400, "invalid_query", "this endpoint does not accept query parameters");
    return sendJson(response, 200, summary);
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
});

server.on("error", (error) => {
  console.error("NexusFlow preview server failed:", error.message);
  process.exitCode = 1;
});
