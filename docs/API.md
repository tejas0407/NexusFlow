# Local API

The local Node.js server serves the dashboard and its API. Workspace data is saved in `backend/data/store.json`, which is ignored by Git. Seed devices and generated readings are simulated; no physical devices, authentication, cloud storage, or remote deployment are configured.

## Summary and data

- `GET /api/health` reports local server health.
- `GET /api/summary` returns online/total device counts, today's event and rule-alert counts, and the configured refresh interval.
- `GET /api/devices` returns all devices.
- `GET /api/rules` returns all rules with their current status and last-trigger time.
- `GET /api/activity` returns recent workspace events.
- `GET /api/notifications` returns rule-triggered alerts and read state.
- `GET /api/settings` returns workspace preferences.

## Devices

`POST /api/devices` creates a device from `{ "name", "metric", "reading" }`. Metrics are `temperature`, `humidity`, `flow`, and `pressure`; the server assigns its unit, ID, online status, and last-seen value.

`PATCH /api/devices/{id}` accepts one or more of `name`, `metric`, `reading`, and `status`. Status can be `online`, `warning`, or `offline`. Changing a device can trigger active rules. `DELETE /api/devices/{id}` removes the device and reevaluates rules.

## Telemetry and simulation

`GET /api/telemetry?metric=temperature&range=6H` supports all four device metrics and ranges `1H`, `6H`, and `24H`. It returns saved `entries`, numeric `values`, and the latest `currentReading` in the selected time range.

`GET /api/readings` returns saved readings newest first. `POST /api/readings` accepts `{ "name", "metric", "value" }` or `{ "deviceId", "value" }`. A matching name and metric reuse an existing device. Each submission is saved and evaluated against active rules.

`POST /api/simulation/tick` generates and saves a new reading for each non-offline simulated device. It evaluates active rules and records resulting activity and alerts.

## Rules and alerts

Rule fields are `name` (1–80 characters), `metric`, `operator` (`>`, `>=`, `<`, `<=`), finite numeric `threshold`, matching `unit`, `severity` (`info`, `warning`, `critical`), optional `status` (`active`, `paused`), and optional `location` (1–80 characters).

- `POST /api/rules/validate` validates a rule without saving it.
- `POST /api/rules` validates and saves a rule, then evaluates current readings.
- `PATCH /api/rules/{id}` accepts any subset of the rule model fields, including `{ "status": "active" }` or `{ "status": "paused" }`. Updated rules are validated and reevaluated against readings.
- `DELETE /api/rules/{id}` removes a rule.
- `POST /api/notifications/read` marks all alerts as read.

A rule produces an alert when a matching device first crosses into its condition. It will alert again if the reading returns outside the condition and later crosses into it again. Paused rules are not evaluated.

## Settings and errors

`PATCH /api/settings` accepts `workspaceName` (1–50 characters) and/or `refreshIntervalSeconds` (`0`, `15`, `30`, or `60`). A zero interval disables dashboard auto-refresh.

JSON writes require `Content-Type: application/json` and are limited to 8 KB. Validation errors return HTTP 422 with an `error.fields` array. Other errors use `{ "error": { "code": "...", "message": "..." }, "sample": true }`.
