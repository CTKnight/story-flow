# Storyline Studio

Storyline Studio is a browser editor built from the published StoryFlow and iStoryline methods. It orders characters within a location hierarchy, aligns groups across adjacent intervals, and solves a sparse quadratic program for the vertical positions. Edits can change the layout constraints or modify SVG paths directly.

[Design overview](Storyline-design.pdf) · [Technical specification, papers and videos](Storyline-clean-room.md) · [JSON and XML formats](docs/format.md) · [Solver benchmarks](docs/benchmark.md) · [Verification results](docs/verification.md)

![Fog Harbor in Storyline Studio](artifacts/studio.png)

## Run locally

Use Python 3.12 and Node.js 22.12 or later. From the directory containing `package.json`, run the following commands. The source checkout requires both npm steps. You can skip them if you downloaded the separate ZIP with a prebuilt `dist/` directory.

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
npm ci
npm run build
python -m uvicorn backend.app:app --host 127.0.0.1 --port 3000
```

Open [Storyline Studio](http://127.0.0.1:3000/). The editor and layout service share an origin. For development, run the backend on port 8100 and start `npm run dev` in another terminal. Vite proxies layout and import requests.

## Compare the Jurassic Park charts

Open the project menu at the upper left and choose **Open Jurassic Park**. Hold **Compare** to see the automatic layout. Release it to return to the authored layout.

With the local server running, open the [authored layout](http://127.0.0.1:3000/?example=jurassic-park), [automatic layout](http://127.0.0.1:3000/?example=jurassic-park&view=auto) or [three-chart comparison](http://127.0.0.1:3000/?example=jurassic-park&compare=xkcd).

The English comparison sheet includes the original hand-lettered Jurassic Park panel from Randall Munroe’s [xkcd #657](https://xkcd.com/657/). The original is licensed for noncommercial use with attribution under [CC BY-NC 2.5](https://creativecommons.org/licenses/by-nc/2.5/). The two reconstructions use approximate event timings and groups inferred from the published figures and story.

[Comparison PDF](public/comparisons/jurassic-xkcd.pdf) · [Editable project](examples/jurassic-park.json) · [Sources and reconstruction steps](docs/jurassic-park.md) · [Artwork credit](references/README.md)

## Try the editor

1. **Read the story.** The default example is Fog Harbor. Use the eye icons on the left to show or hide characters. The **Scenes** tab lists the characters in each group. Choose **Edit story data** from the project menu to change characters, groups and the location tree.
2. **Explore.** Choose **Straighten**, click Qing’s teal line, then undo. Choose **Bundle** and click a group with several characters in the first interval. Double-click the band to expand it. **Drag** changes the order only within the selected intervals. The location hierarchy limits how groups can move past each other.
3. **Create space.** In **Create** mode, choose **Space**. Draw horizontally between two groups to select a time range, then cross that stroke vertically. Drag down to widen the gap or up to narrow it. You can also set the interval range, upper character and scale factor in the properties panel.
4. **Shape the story.** **Reorder** affects the entire track. **Shift** moves one group above or below a reference group. **Redraw** lets you sketch a new path along the time axis. For **Relations**, select two characters, choose **Twine**, **Merge** or **Connect**, and drag horizontally over a time range. **Annotate** adds text, shapes and local images.
5. **Review edits.** Select a character to change the color, stroke width or dash pattern. Use **History** to disable individual layout or drawing edits. Press Ctrl/Cmd+Z to undo, add Shift to redo, or press Esc to return to **Select**.
6. **Save and share.** The browser saves drafts in IndexedDB. Press Ctrl/Cmd+S to download an editable project. Import JSON or XML from the project menu. **Export** saves the full timeline as an SVG with editable text and paths and leaves out the editor controls.

## Open an earlier draft

The English release keeps separate drafts for the main workspace and both Jurassic Park views. To work on a draft from an earlier release, use the same browser and site address and append `?draft=legacy` to the [main workspace](http://127.0.0.1:3000/?draft=legacy) or `&draft=legacy` to an example URL. The first visit copies the earlier draft. Later visits reopen that copy. Editing the copy leaves both the original draft and your English workspace intact.

## Run the checks

The Python and frontend test suites run independently. The browser checks require the production server above. Set `STORY_URL` to test a different local address. The scripts prefer system Chromium. If it is unavailable, install Chromium with `python -m playwright install chromium` after installing the development requirements.

```bash
python -m pip install -r requirements-dev.txt
python -m pytest -q
npm test
python tests/e2e.py
python tests/jurassic_e2e.py
python tests/capture.py
PYTHONPATH=. python tests/latency.py
python -m backend.benchmark
```

## Project structure

- `backend/order.py` builds a dynamic hierarchy, checks for order conflicts and sweeps the timeline in both directions.
- `backend/alignment.py` uses relative displacement counts and weighted dynamic programming to align adjacent groups.
- `backend/solver.py` preserves manual constraints, selects compatible automatic alignments and computes coordinates using SciPy and OSQP.
- `backend/project.py` and `backend/app.py` validate projects, parse XML, run the solver in a separate process and expose the HTTP API.
- `src/geometry.ts` builds paths, location outlines, splines and relationship marks. `src/Canvas.tsx` and `src/gestures.ts` manage the SVG canvas and pointer input.
- `src/store.ts` manages history, request revisions, layout caching, file transfers and local storage.

## Scope and limitations

This independent implementation draws on the papers, public videos and a separately written specification. It uses no author code, ports or original test answers. The XML format is specific to Storyline Studio. The [specification](Storyline-clean-room.md) explains indexing, tie-breaking, gesture thresholds and conflict handling. The design overview shows an early proposal. The running editor reflects the current interface.

The editor targets desktop browsers and linear timelines. Each character can belong to at most one group at a time. Structural changes prompt you before clearing layout edits and annotations. You can undo them. Renaming a character, changing a color or editing a title preserves existing edits. Reloading restores the draft, while the undo stack lasts only for the current page session.

Redrawing a line preserves group membership. The editor warns you about strokes outside the allowed range. Large stories still need performance work. The [local measurements](docs/benchmark.md) depend on the test data and hardware and cannot be compared directly with published timings.
