"use strict";

async function requestJson(url, options = {}) {
  const response = await fetch(url, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message || "Request failed");
  return data;
}

const form = document.querySelector("#reading-form");
if (form) form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const result = document.querySelector("#form-result");
  const button = form.querySelector("button");
  const fields = new FormData(form);
  button.disabled = true;
  result.textContent = "Saving…";
  try {
    const data = await requestJson("/api/readings", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: fields.get("name"), metric: fields.get("metric"), value: Number(fields.get("value")) }) });
    result.textContent = `Saved ${data.reading.value} ${data.reading.unit} for ${data.reading.deviceName}.`;
    form.elements.value.value = "";
  } catch (error) { result.textContent = `Could not save reading. ${error.message}`; }
  finally { button.disabled = false; }
});

const rows = document.querySelector("#history-rows");
if (rows) {
  let entries = [];
  const status = document.querySelector("#history-status");
  const search = document.querySelector("#history-search");
  const metric = document.querySelector("#history-metric");
  function renderHistory() {
    const query = search.value.trim().toLowerCase();
    const matching = entries.filter((entry) => (metric.value === "all" || entry.metric === metric.value)
      && `${entry.deviceName} ${entry.deviceId}`.toLowerCase().includes(query));
    rows.replaceChildren();
    for (const entry of matching.slice(0, 500)) {
      const row = document.createElement("tr");
      for (const value of [entry.deviceName, entry.metric, `${entry.value} ${entry.unit}`, new Date(entry.createdAt).toLocaleString(), entry.source]) {
        const cell = document.createElement("td");
        cell.textContent = value;
        row.append(cell);
      }
      rows.append(row);
    }
    status.textContent = matching.length > 500 ? `Showing 500 of ${matching.length} matching readings. Narrow the filters to see more.` : `${matching.length} matching readings`;
  }
  async function loadHistory() {
    status.textContent = "Loading readings…";
    try { entries = (await requestJson("/api/readings")).items; renderHistory(); }
    catch (error) { status.textContent = `Could not load readings. ${error.message}`; }
  }
  search.addEventListener("input", renderHistory);
  metric.addEventListener("change", renderHistory);
  document.querySelector("#history-refresh").addEventListener("click", loadHistory);
  loadHistory();
}
