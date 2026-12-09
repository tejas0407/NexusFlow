# Starter Roadmap

This roadmap is a planning scaffold, not a confirmed specification. Adjust it after the mentor clarifies the project requirements and schedule.

## Phase 1 — Confirm scope

- Review the assignment and collect mentor requirements.
- Identify users, device/simulator inputs, telemetry fields, dashboard views, rule conditions, and expected actions.
- Confirm timeline, acceptance criteria, and permitted external services.
- Write user stories and a short definition of done.

## Phase 2 — Design the system

- Choose the technology stack based on confirmed requirements.
- Sketch the main user flows and dashboard.
- Define telemetry, device, and rule data shapes.
- Document ingestion, storage, rule evaluation, and alert flows.
- Identify privacy, security, reliability, and performance needs.

## Phase 3 — Build a thin end-to-end slice

- Create the application skeleton and local development setup.
- Add one device or simulator input and a small telemetry path.
- Display recent readings in the UI.
- Add one representative rule and show its evaluation result.
- Keep secrets in local environment configuration, not source control.

## Phase 4 — Complete and refine

- Implement the agreed dashboard, device management, rule management, and history features.
- Handle invalid inputs, missing data, reconnects, and rule edge cases.
- Improve accessibility and responsive behavior.
- Record setup and operation instructions.

## Phase 5 — Review and submit

- Check the agreed acceptance criteria with the mentor.
- Prepare project documentation, report, and presentation.
- Capture a clear demo flow and note known limitations.
- Submit periodic progress updates and final deliverables.

## Working log

Add dated entries as work proceeds. Record completed outcomes, decisions, blockers, and next steps without including confidential company information.

### Week 2 — 17–22 November 2026

- Built a responsive dashboard prototype with summary cards, telemetry charts, a searchable device list, and sample rule activity.
- Added chart metric and time-range controls, plus preview notices for actions that still need confirmed requirements or live integrations.
- Kept all dashboard values explicitly labeled as illustrative sample data; no device connections or rule execution are implemented yet.
- Next: confirm the expected device inputs, telemetry fields, dashboard scope, and rule actions before connecting a backend.

### 5 December 2026 — Backend starter

- Added a dependency-free Node.js preview server for the dashboard and read-only sample API routes for summary, devices, telemetry, and rules.
- Kept records in memory and clearly marked the API payloads as sample data while the storage and device requirements remain open.
- Next: validate API inputs and connect the dashboard to the local API.

### 6 December 2026 — API validation

- Added consistent structured error codes and messages for request, route, static-file, and telemetry validation failures.
- Rejected unsupported and repeated telemetry query parameters and query strings on endpoints that do not accept them.
- Next: connect dashboard summary and device list to the API while keeping sample-data fallbacks.

### 7 December 2026 — Dashboard summary and devices

- Connected dashboard summary cards and the device table to the local summary and device endpoints.
- Kept built-in sample fallbacks for direct-file viewing and API failures, and escaped API-provided device text before rendering it into the table.
- Next: load the selected chart metric and time range from the telemetry endpoint.

### 8 December 2026 — Telemetry chart integration

- Connected metric and time-range controls to the telemetry API and validated response metric, range, unit, and numeric readings before drawing the chart.
- Kept chart fixtures as a visible fallback when the API is unavailable and ignored stale responses after a control change.
- Next: define the rule model and add rule listing plus validation behavior.

### 9 December 2026 — Rule model and validation API

- Documented a rule shape and added validation-only `POST /api/rules/validate`, including field-level errors, metric/unit checks, allowed operators, and request size/content-type handling.
- Kept `GET /api/rules` as a sample listing; validation does not create or persist rules.
- Next: connect rule activity and agreed controls to the frontend.

### 9 December 2026 — Interactive dashboard prototype

- Connected the device list to status filters and working pagination, and added in-memory simulated device creation.
- Added rule creation through the validation API, rule pause/resume controls, recent sample notifications, and a dashboard refresh action.
- All mutations reset when the preview server restarts; no hardware feed, durable database, or automated rule evaluation is connected.
- Next: complete the integration review and prepare the final project demo and report.

### 9 December 2026 — Working local application

- Added a local JSON store so devices, rules, workspace preferences, notifications, and activity survive server restarts.
- Added device edit and delete, rule deletion, an explicit status filter, generated telemetry for all four metrics, and an active rule evaluator that records alerts.
- Connected workspace naming and automatic refresh settings, and removed the remaining fixed summary figures and sample-only navigation controls.
- Physical device ingestion and remote hosting remain integration work; the local application runs end to end with simulated readings.
