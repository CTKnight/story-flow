# Verification results

These checks ran in a Linux x86_64 cloud environment with Python 3.12, Node.js 24 and system Chromium. Browser tests use the production frontend and local FastAPI solver on the same origin. Each test runs in an isolated browser context to keep existing user drafts intact.

## Results

| Check | Result |
| --- | --- |
| Strict TypeScript checks and Vite production build | Passed |
| pytest | 53 passed across 16 layout, 29 API and validation, and 8 Jurassic Park tests |
| Vitest | 11 passed across 8 geometry tests and 3 tests of revisions, undo and error handling |
| Chromium editor workflow | All eight groups passed without uncaught page errors |
| Layout screenshots | [1440 × 900](../artifacts/studio.png) · [1280 × 760](../artifacts/studio-1280.png) · [390 × 820](../artifacts/studio-390.png) |

Backend coverage includes reducing the crossing count for four characters from 6 to 4 to 0, checking dynamic programming against exhaustive search, centering a single frame, handling absent characters, random groups, shifts across scenes, conflict recovery, overlapping intervals and format limits. The test run produced two third-party deprecation warnings, one from AnyIO’s pytest plugin and one from Starlette’s use of httpx in TestClient.

Frontend checks cover cubic splines, twining, connections, merging, local curves, interrupted tracks and late responses to superseded requests. The comparison tests match every event label to the English story and check the embedded xkcd PNG against the original file and its SHA-256 digest.

The [Jurassic Park replay](../tests/jurassic_e2e.py) checks 14 tracks in each layout, endpoints, injury and event markers, the Compare control, disabling and undoing scene placement in History, both SVG downloads, importing the example into the main workspace and undoing the import. It also exercises the English xkcd sheet, including the narrow-screen menu, zoom controls and the downloaded PDF. See the [example guide](jurassic-park.md).

## Browser checks

| Action | Expected result |
| --- | --- |
| Load, hold Compare, toggle visibility and zoom | Five tracks load. Holding Compare hides annotations and shows the automatic layout. Releasing restores the edited view. |
| Change color, undo, redo and disable an edit in History | Style and local relationship edits send no additional solver requests. |
| Annotate, reload, export SVG and JSON, import XML and JSON | Text and color persist after reload. The exported SVG includes labels and intervals and omits interaction controls. The project survives a round trip. Importing an invalid story with Zhou in two simultaneous groups returns HTTP 422 and preserves the previous canvas. |
| Straighten, bundle and double-click to expand | Track height stays constant across consecutive intervals. The bundle count goes from 0 to 1 and back to 0. |
| Draw a horizontal stroke followed by a vertical one, then shift a group | The selected gap expands. Other intervals retain their coordinates. Every member of the target group moves above the reference group. |
| Drag locally and reorder globally | Only the middle of three intervals changes on a local drag. Confirming the global edit changes all three. |
| Redraw and twine tracks | Only the targeted paths change. The editor sends no layout request. The downloaded project contains the twining edit. |
| Edit story data | Adding a character to a scene shows a fourth track. Undo restores three. |

[Exported SVG](../artifacts/chart.svg) · [Reimportable project](../artifacts/session.json) · [Three-character twining example](../artifacts/linked.json) · [Browser test script](../tests/e2e.py)

## Spacing latency

The [latency script](../tests/latency.py) runs headless Chromium at 1440 × 900. For each story it imports the automatic layout and performs 30 two-stroke gestures. Every trial selects the largest gap in the first interval, varies the vertical stroke length, waits for a new solver response and undoes the edit.

Timing starts at the second stroke’s `pointerup` and ends at the second `requestAnimationFrame` callback after the SVG path’s `d` attribute changes. The result includes the request, layout calculation and page update. It estimates when the new drawing is ready to display. It excludes initial startup, network time between the user and cloud environment, and display hardware latency.

| Input | Trials | Median | P95 |
| --- | ---: | ---: | ---: |
| Fog Harbor, 5 characters and 6 intervals | 30 | 45.70 ms | 46.90 ms |
| Synthetic story, 14 characters and 50 intervals | 30 | 78.95 ms | 104.44 ms |

Both P95 values were below the design target of 300 ms after pointer release in this environment. These measurements cover local spacing only. Other gestures, the 16.7 ms frame target during dragging, touchscreens and browser performance on large inputs remain unmeasured.

[Raw timings](../artifacts/latency.json) · [Solver benchmarks and larger inputs](benchmark.md) · [Setup and test commands](../README.md)
