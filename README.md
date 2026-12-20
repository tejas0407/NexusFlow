# NexusFlow

**NexusFlow: Visual IoT Telemetry & Rule Engine** is Tejas Vikram Singh's Infotact Solutions internship project.

## Status

NexusFlow is a working local IoT operations application with a responsive dashboard, a Node.js API, persistent workspace data, device and rule management, simulated telemetry, rule evaluation, notifications, and activity history. The included devices and generated readings are simulated; no physical IoT hardware or remote service is connected.

## Project at a glance

- **Internship domain:** Web Development
- **Internship role:** Associate L1 Intern
- **Internship dates:** 10 November–10 December 2026 (dates stated in the assignment letter)
- **Internship duration field:** 3 months
- **Project completion duration field:** 1 month
- **Project:** NexusFlow: Visual IoT Telemetry & Rule Engine

The assignment letter contains both the one-month project completion field and the three-month duration field. These are recorded as written; confirm the intended delivery schedule with the mentor.

## Initial documents

- [Project brief](docs/PROJECT_BRIEF.md)
- [Architecture flow](docs/ARCHITECTURE.md)
- [Local API contract](docs/API.md)
- [Starter roadmap](docs/ROADMAP.md)
- [Ten-section execution plan](docs/10_DAY_EXECUTION_PLAN.md)
- [Frontend dashboard](frontend/index.html)

## Getting started

Open the dashboard, [submit a measurement](frontend/submit.html), browse [reading history](frontend/readings.html), or read the [project guide](frontend/guide.html). The submission form saves measurements to the workspace, reuses devices with the same name and measurement, and checks active rules. Use the links through the running website so the API is available.

For a hosted instance, set `HOST` to `0.0.0.0`, set `PORT` to the port supplied by your host, and set `NEXUSFLOW_DATA_FILE` to a file on persistent storage. Anyone who can reach this instance can read and modify the shared workspace. Use a controlled environment for demonstrations. The repository alone does not deploy a running server.

The included container can be built with `docker build -t nexusflow .` and run with `docker run -p 4173:4173 -v nexusflow-data:/data nexusflow`. Open `http://127.0.0.1:4173` after startup. Mount the data volume to retain readings when replacing the container.

Run `npm start` from the repository root and open `http://127.0.0.1:4173` (or run `node backend/server.js`). No dependency installation is required. Run `npm test` to exercise the API workflows. The app creates `backend/data/store.json` on first run and saves device, rule, setting, notification, and activity changes there. This local data file is ignored by Git. Use the dashboard to create, edit, filter, and remove devices; generate new readings; create, edit, pause, and delete rules; review and mark alerts read; and update the workspace name and refresh interval. Active rules evaluate generated readings. The app binds to `127.0.0.1`; readings are simulated and do not come from physical devices.

### Local API

- `GET /api/health`
- `GET /api/summary`
- `GET /api/devices`
- `GET /api/readings` (saved measurements, newest first)
- `POST /api/readings` (JSON with `name`, `metric`, and numeric `value`, or `deviceId` and `value`)
- `POST /api/devices` (create a saved simulated device)
- `PATCH /api/devices/{id}` and `DELETE /api/devices/{id}`
- `GET /api/telemetry?metric=temperature&range=6H` (`temperature`, `humidity`, `flow`, or `pressure`; ranges `1H`, `6H`, or `24H`)
- `POST /api/simulation/tick` (generate and save readings)
- `GET /api/rules`
- `POST /api/rules` (validate and save a rule)
- `PATCH /api/rules/{id}` and `DELETE /api/rules/{id}`
- `POST /api/rules/validate` (validate a rule JSON body; does not save it)
- `GET /api/activity` and `GET /api/notifications`
- `POST /api/notifications/read`
- `GET /api/settings` and `PATCH /api/settings`

The starter records and generated readings are marked as simulated data. Errors use a consistent `{ "error": { "code": "...", "message": "..." }, "sample": true }` shape. The telemetry endpoint defaults to `temperature` and `6H`; it rejects unsupported or repeated query parameters and invalid metric or range values.

## Internship deliverables

The assignment letter lists source code (if applicable), project documentation, a project report, a presentation, model evaluation results (if applicable), and a final demonstration (if applicable). It also expects periodic progress updates and work to be original.

