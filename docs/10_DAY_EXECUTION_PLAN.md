# Ten-Section Build and Submission Plan

## Schedule constraint

The plan starts on 5 December 2026 and must finish by the assignment letter's 10 December end date. That leaves six calendar dates. The ten items below are work sections, not ten separate calendar days; some dates contain two sections. Commit each section when its work is actually done. Do not backdate commits.

The application MVP is targeted for completion at the end of Section 8 on 9 December. Sections 9–10 cover final documentation and submission preparation on 10 December.

| Section | Target date | Work and commit outcome |
|---|---|---|
| 1 | 5 Dec | Create the local preview API and serve the existing frontend; commit the backend starter. |
| 2 | 6 Dec | Validate API parameters and define consistent response and error shapes. |
| 3 | 7 Dec | Connect dashboard summary and device list to the API; keep a clear sample-data fallback. |
| 4 | 7 Dec | Connect chart metric and time-range controls to the telemetry endpoint. |
| 5 | 8 Dec | Define the rule model and add rule listing plus validation behavior. |
| 6 | 8 Dec | Connect rule activity and agreed rule controls to the frontend. |
| 7 | 9 Dec | Add the agreed local persistence approach and handle empty, invalid, and unavailable data states. |
| 8 | 9 Dec | Integrate the application flow and freeze the working MVP for its demonstration. |
| 9 | 10 Dec | Finalize setup, architecture, API, limitations, and project report documentation. |
| 10 | 10 Dec | Prepare the demo script and presentation; make the final submission commit. |

## Requirements still to confirm

The assignment letter names an IoT telemetry and rule engine but does not define hardware, telemetry fields, rule actions, storage, authentication, or deployment. Confirm these with the mentor before treating the sample API as the final specification. The first backend slice is intentionally read-only and uses in-memory preview fixtures.
