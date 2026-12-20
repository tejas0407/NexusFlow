"use strict";

const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const projectRoot = path.resolve(__dirname, "..");
const port = 43000 + (process.pid % 15000);
const baseUrl = `http://127.0.0.1:${port}`;
const storeFile = path.join(os.tmpdir(), `nexusflow-test-${process.pid}.json`);
let server;

async function startServer() {
  server = spawn(process.execPath, [path.join(projectRoot, "backend", "server.js")], {
    cwd: projectRoot,
    env: { ...process.env, PORT: String(port), NEXUSFLOW_DATA_FILE: storeFile },
    stdio: "ignore",
  });
  for (let attempt = 0; attempt < 70; attempt += 1) {
    if (server.exitCode !== null) throw new Error("NexusFlow server exited during startup");
    try {
      const response = await fetch(`${baseUrl}/api/health`);
      if (response.ok) return;
    } catch {
      // The server is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("NexusFlow server did not become ready");
}

async function stopServer() {
  if (!server || server.exitCode !== null) return;
  await new Promise((resolve) => {
    server.once("exit", resolve);
    server.kill();
  });
}

async function request(route, method = "GET", body) {
  const response = await fetch(`${baseUrl}${route}`, {
    method,
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = response.headers.get("content-type")?.includes("application/json")
    ? await response.json()
    : await response.text();
  return { response, data };
}

test("local API supports saved device, rule, telemetry, alert, and settings workflows", async () => {
  try {
    await startServer();
    let result = await request("/api/health");
    assert.equal(result.data.mode, "local-simulation");
    result = await request("/");
    assert.ok(result.data.includes('id="device-filter"'));
    assert.ok(result.data.includes('<option value="offline">Offline</option>'));
    assert.ok(result.data.includes('id="simulate-readings"'));
    assert.ok(result.data.includes('id="settings-form"'));
    for (const page of ["submit", "readings", "guide"]) {
      result = await request(`/${page}.html`);
      assert.equal(result.response.status, 200);
      assert.ok(result.data.includes("NexusFlow"));
    }
    for (const asset of ["/portal.js", "/portal.css", "/app.js", "/styles.css"]) {
      result = await request(asset);
      assert.equal(result.response.status, 200);
    }

    result = await request("/api/summary");
    assert.equal(result.data.devicesOnline, 3);
    assert.equal(result.data.devicesTotal, 4);
    assert.equal(result.data.rulesTriggered, 3);

    for (const metric of ["temperature", "humidity", "flow", "pressure"]) {
      result = await request(`/api/telemetry?metric=${metric}&range=1H`);
      assert.equal(result.response.status, 200);
      assert.equal(result.data.metric, metric);
      assert.ok(Array.isArray(result.data.values));
      if (result.data.currentReading !== null) assert.equal(result.data.values.at(-1), result.data.currentReading);
    }

    result = await request("/api/devices", "POST", { name: "Test humidity", metric: "humidity", reading: 80 });
    assert.equal(result.response.status, 201);
    const deviceId = result.data.device.id;
    result = await request(`/api/devices/${deviceId}`, "PATCH", { reading: 90, status: "warning" });
    assert.equal(result.response.status, 200);
    assert.equal(result.data.device.reading, 90);
    result = await request("/api/summary");
    assert.equal(result.data.devicesTotal, 5);
    assert.equal(result.data.devicesOnline, 4);

    result = await request("/api/simulation/tick", "POST");
    assert.equal(result.response.status, 200);
    assert.equal(result.data.items.length, 5);

    result = await request("/api/rules", "POST", {
      name: "Test temperature rule", metric: "temperature", operator: ">", threshold: 6,
      unit: "°C", severity: "info",
    });
    assert.equal(result.response.status, 201);
    const ruleId = result.data.rule.id;
    result = await request(`/api/rules/${ruleId}`, "PATCH", { name: "Renamed rule", threshold: 16, location: "" });
    assert.equal(result.data.rule.name, "Renamed rule");
    assert.equal(result.data.rule.threshold, 16);
    assert.equal(result.data.rule.location, undefined);
    result = await request(`/api/rules/${ruleId}`, "PATCH", { status: "paused" });
    assert.equal(result.data.rule.status, "paused");
    result = await request(`/api/rules/${ruleId}`, "DELETE");
    assert.equal(result.data.deleted, ruleId);

    result = await request("/api/activity");
    assert.ok(result.data.items.some((event) => event.type === "rule.triggered"));
    result = await request("/api/notifications/read", "POST");
    assert.equal(result.response.status, 200);
    result = await request("/api/notifications");
    assert.ok(result.data.items.every((event) => event.read));

    result = await request("/api/settings", "PATCH", { workspaceName: "NexusFlow Test", refreshIntervalSeconds: 0 });
    assert.equal(result.data.workspaceName, "NexusFlow Test");
    await stopServer();
    await startServer();
    result = await request("/api/settings");
    assert.equal(result.data.workspaceName, "NexusFlow Test");
    result = await request("/api/devices");
    assert.equal(result.data.items.length, 5);
  } finally {
    await stopServer();
    await fs.rm(storeFile, { force: true });
  }
});

test("visitor submissions feed history, telemetry and rules and survive restart", async () => {
  try {
    await fs.rm(storeFile, { force: true });
    await startServer();
    let result = await request("/api/readings", "POST", { name: "Lab sensor", metric: "temperature", value: 42 });
    assert.equal(result.response.status, 201);
    const id = result.data.device.id;
    assert.equal(result.data.reading.source, "submitted");
    result = await request("/api/readings", "POST", { name: "lab sensor", metric: "temperature", value: 43 });
    assert.equal(result.data.device.id, id);
    result = await request("/api/telemetry?metric=temperature&range=1H");
    assert.equal(result.data.currentReading, 43);
    assert.equal(result.data.entries.at(-1).deviceId, id);
    result = await request("/api/readings", "POST", { name: "Invalid", metric: "unknown", value: 1 });
    assert.equal(result.response.status, 422);
    result = await request("/api/readings", "POST", { deviceId: "missing", value: 1 });
    assert.equal(result.response.status, 404);
    result = await request("/api/notifications");
    assert.ok(result.data.items.some((item) => item.message.includes("Lab sensor")));
    await stopServer();
    await startServer();
    result = await request("/api/readings");
    assert.ok(result.data.items.some((item) => item.deviceId === id && item.value === 43));
    result = await request(`/api/devices/${id}`, "DELETE");
    assert.equal(result.response.status, 200);
  } finally {
    await stopServer();
    await fs.rm(storeFile, { force: true });
  }
});
