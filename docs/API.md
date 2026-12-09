# Preview API Contract

This contract documents the local preview API. All returned records are illustrative sample data; the API has no persistence, authentication, or rule execution.

## Rule model

A rule validation request uses this JSON shape:

```json
{
  "name": "Cold room temperature warning",
  "metric": "temperature",
  "operator": ">",
  "threshold": 8,
  "unit": "°C",
  "severity": "warning",
  "status": "active",
  "location": "Storage A"
}
```

| Field | Requirement |
|---|---|
| `name` | Required string, trimmed, 1–80 characters. |
| `metric` | Required: `temperature`, `humidity`, `flow`, or `pressure`. |
| `operator` | Required: `>`, `>=`, `<`, or `<=`. |
| `threshold` | Required finite JSON number. |
| `unit` | Required and must match its metric: `°C`, `%`, `L/min`, or `kPa`. |
| `severity` | Required: `info`, `warning`, or `critical`. |
| `status` | Optional: `active` or `paused`; defaults to `active`. |
| `location` | Optional string, trimmed, 1–80 characters if supplied. |

Unknown fields are rejected. Numeric ranges and rule actions remain unspecified until requirements are confirmed. The rule list adds server-side `id` and `lastTriggered` fields to its sample records; these are not accepted in validation input.

## Device endpoints

### `GET /api/devices`

Returns the current sample and simulated devices as `{ "items": [...], "sample": true }`.

### `POST /api/devices`

Creates an in-memory simulated device from `{ "name", "metric", "reading" }`. `metric` must be `temperature`, `humidity`, `flow`, or `pressure`; the server assigns the unit, identifier, online status, and last-seen time. It returns HTTP 201. The device disappears when the preview server restarts.

## Rule endpoints

### `GET /api/rules`

Returns the illustrative rule list as `{ "items": [...], "sample": true }`.

### `POST /api/rules/validate`

Accepts `Content-Type: application/json` and validates one proposed rule. The body limit is 8 KB. This endpoint does not create, save, or execute a rule.

A valid request returns HTTP 200:

```json
{
  "valid": true,
  "rule": {
    "name": "Cold room temperature warning",
    "metric": "temperature",
    "operator": ">",
    "threshold": 8,
    "unit": "°C",
    "severity": "warning",
    "status": "active",
    "location": "Storage A"
  },
  "sample": true
}
```

Invalid rule fields return HTTP 422 with `error.code` set to `invalid_rule` and a `fields` array of `{ "field", "message" }` entries. Unsupported media types, malformed JSON, empty bodies, and oversized bodies return 415, 400, 400, and 413 respectively, using the common error envelope documented in the README.

### `POST /api/rules`

Accepts the same rule model and validation as the validation endpoint, then adds the rule to the current in-memory preview list. Returns HTTP 201. The rule is not persisted and is not evaluated against telemetry.

### `PATCH /api/rules/{id}`

Accepts `{ "status": "active" }` or `{ "status": "paused" }` and updates the sample rule for the rest of the current server session. It does not enable a rule engine or trigger notifications.
