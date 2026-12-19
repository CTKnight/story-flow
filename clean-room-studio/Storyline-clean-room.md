# Storyline Studio • A clean-room design for StoryFlow and iStoryline

**Design review draft · v1** · [Design diagrams and interface sketches](./Storyline-design.pdf) · [Sources and video timestamps](#sources)

Storyline Studio is a proposed desktop browser editor with a shared layout engine. Import a story to compute a reproducible **StoryFlow baseline**. Use **Explore** to follow characters through events and locations. In **Create**, use the authoring techniques from iStoryline to adjust order, event placement, spacing, curves and relationships. Keep the automatic layout available for comparison in the same viewport.

This design follows iStoryline §§4.1–4.2 and Figure 7. The paper explicitly uses StoryFlow for automatic layout and introduces author control during ordering, alignment and compaction. The engineering consequence is simple. **Recompute from the earliest stage an edit affects. A styling change should never trigger a layout request.**

## 1. Scope and independence

- **Evidence.** This design draws on the two papers, two main videos, five interaction clips and the published descriptions on the papers’ publication and supplementary material pages. We reviewed no source code, repositories, application scripts or implementation packages from the authors. We did not inspect the original applications’ internal state. References to the papers identify published claims, video observations describe visible behavior, and proposals are independent design decisions.
- **Goal.** Reproduce how the charts express relationships, how the layout is optimized and how people can interact with it. For acceptance testing, keep the inputs, recorded gestures and results together. The design makes no claim of matching the original file formats, pixel coordinates, colors, gesture sensitivity or runtime. The design sketches use an original test story.
- **First release.** Start with structured character, event and location data on a linear timeline. Each character may belong to at most one interaction group per interval. Screenplay extraction, complex flashbacks, simultaneous appearances in multiple places and authoring a story on a blank canvas are outside the initial scope. StoryFlow §8 discusses chronology and multiple group memberships. iStoryline §7 also lists limitations involving Turning, hand-drawn strokes and creation from scratch.
- **Development method.** Use this specification, the published papers and videos, and independently designed fixtures. Limit external dependencies to general-purpose numerical, graphics and application libraries. Give each test a figure reference, a video timestamp or an explicit record of its independent design. Check the provenance and type of new material before using it. Exclude the authors’ implementations, ports and expected test outputs extracted from those implementations.

## 2. Reading and editing a story

### 2.1. Reading the chart

Time runs from left to right. Vertical order and distance convey relationships. Each character follows a continuous line while present. Members of one interaction group, called a *session* in StoryFlow, appear next to each other. Wider gaps separate groups. Pale nested outlines show location membership. One location may contain several groups. A crossing between intervals alone does not establish an interaction. StoryFlow Figures 3 and 13 and the video at 03:08–03:21 show how an incorrect location hierarchy can mislead readers.

For the analysis in iStoryline §3, the authors selected 34 of 74 hand-drawn charts and identified 19 visual elements across five dimensions. These cover characters, relationships, plot and events, structure and location, and decoration. A designer may deliberately add turns or empty space. Create mode should preserve those choices. In the Narnia example at 02:20–03:23 of the main video, the designer separates two worlds, uses steps to show entry and return, then adjusts spacing and color.

**Proposed workspace**

| Area | Behavior |
| --- | --- |
| Header | Import stories, switch between Explore and Create, undo or redo edits, hold Compare to see the automatic layout, and export SVG. Keep the visible time range and current selection when switching modes. |
| Left panel | List characters, the location tree and events. Hovering highlights one character’s entire path and dims the others. Toggling the eye icon changes visibility only. Removing a character from the layout rebuilds the relationship trees. |
| Canvas | Place the time ruler at the top. Draw location outlines, character lines or bundles, relationship symbols, annotations and gesture previews in that order. Attach endpoint labels to their lines. Zoom and pan affect the viewport only. |
| Right panel | Show the current tools and distinguish between the current interval, the entire line and the selected range. List affected characters, intervals and conflicts. Allow users to disable individual edits. |
| Footer | Provide a timeline overview and a range selector. Lock time and zoom during comparison so a viewport change cannot be mistaken for a layout change. |

### 2.2. A walkthrough with an original story

The [Fog Harbor JSON example](./fog-harbor.json) includes five characters, six equal intervals and three illustrative edits. Time starts at zero. All ranges include the start and exclude the end, so intervals 03–04 cover `[2, 4)`. The file’s `checks` describe expected behavior at the design stage. See the separate [verification report](./docs/verification.md) for test results.

The root location has two children, Port and Sea. Port contains Dock and Tower. Sea contains Patrol boat. Each populated cell below represents one group, with names in their initial input order. For reproducible diagrams, this example places Port above Sea and Dock above Tower.

| Location | 01 Standby | 02 Departure | 03 Fog | 04 Search | 05 Beacon | 06 Return |
| --- | --- | --- | --- | --- | --- | --- |
| Dock | Qing, Man, Zhou | Qing, Man | Qing | Qing | Qing, Lan, Qiao | Qing, Lan, Qiao, Man, Zhou |
| Tower | Lan, Qiao | Lan, Qiao | Lan, Qiao | Lan, Qiao | — | — |
| Patrol boat | — | Zhou | Man, Zhou | Man, Zhou | Man, Zhou | — |

1. In Explore, select Zhou. Follow the line out to sea in interval 02, into a group with Man in 03 and back to port in 06. Bundle the two people on the patrol boat, then double-click the band to trace each individual again.
2. In Create, select **Space**. Draw a horizontal stroke between Tower and Patrol boat across intervals 03–04. Cross it with a vertical stroke to widen the gap. Tower is empty in interval 05. Check that every character’s coordinates in 05 stay fixed. Add the label “Radio silence” in the new space.
3. Select Man and Zhou for part of interval 04. Choose **Relations** and apply **Twine** to show cooperation. The crossings drawn by that symbol do not count toward the automatic layout’s crossing metric. Hold **Compare** to check the baseline, then undo the twining edit. The extra space and annotation should remain.

## 3. Mapping interactions to layout stages

The first two columns summarize the papers and videos. The last two specify the proposed implementation and acceptance criteria. Any stage may run again. After an upstream change, replay downstream edits using stable character and event IDs and time ranges.

| Tool and evidence | Action and visible result | Earliest stage affected | Minimum acceptance criterion |
| --- | --- | --- | --- |
| Add or remove data · StoryFlow §§3 and 6, 00:50–01:00 | Add or remove characters, groups or locations and regenerate the chart. The video changes the character list. | Relationship tree | Removing a character leaves no orphaned lines, empty groups or empty outlines. Restoring the input restores the character. |
| Drag · Dragging, 01:00–01:12 | Move a character or group to a new position in a specified interval. | Ordering | Add precedence constraints only in the selection. Adjacent transitions may change. No new global order constraint remains. |
| Straighten · Straightening, 01:12–01:21 | Select a character and make the line horizontal throughout each continuous appearance. | Alignment | The vertical coordinate stays constant across a continuous run. Other characters can move to make room. |
| Bundle · Bundling, 01:21–01:34, Figure 7 | Collapse a group into a band. Double-click to expand one level at a time. | Compaction | Internal spacing drops to zero. Band width reflects membership and the band blends member colors. Expansion restores identifiable members and their order. |
| Reorder · iStoryline Shifting, §4.3, Equation 1, 01:18–01:30 | Drag an entire character line between other characters. | Ordering | Convert the drop into relative precedence and check every interval where the characters appear together. Preview the scope before committing. |
| Shift · Bending, Equation 2, 01:30–01:42 | Move a set of segments above or below a reference event to create a step or a change in elevation. | Alignment, then compaction | All segments in the target group must lie on the requested side of the reference group, even when the groups occur at different times. |
| Space · Scaling, 01:42–01:54 | Select a time range with a horizontal stroke. Cross it with a second stroke whose vertical extent controls the gap. | Compaction | Change only the chosen gap in the selected range. Preserve the time scale, viewport, group membership and order. |
| Redraw · Curving, Equation 3, 01:54–02:08 | Select a character and draw the desired trajectory. The editor smooths the selected segment. | Local geometry | The fitted segment moves closer to the stroke and rejoins the line at its endpoints. Other characters keep their layout coordinates. |
| Relations · Linking, 02:08–02:19 | Select characters and a range, then choose Merge, Twine or Connect. The video demonstrates Twining. | Local symbols | Store participants and range. Preserve the base paths and groups. The solver request count stays unchanged. |
| Annotate and style · Embellishment, 00:20–01:15 and from 02:56 | Adjust colors, stroke widths and patterns. Add text, shapes or images and change annotation size and orientation. | Rendering | Layout anchors remain fixed after styling. Exports include annotations and omit selection frames. |

Straighten fixes a character’s vertical coordinate across time. Reorder fixes only relative precedence, so a line can rise or fall while remaining above another character. Bundle provides a reversible overview of a group. A merge symbol in Create mode preserves both underlying character records.

## 4. Layout engine

### 4.1. Data model and intermediate results

StoryFlow §3 and Figure 2 describe two logical inputs in XML. Each occupied cell in a character-by-interval matrix records a session ID. A location tree assigns each group to its location. iStoryline §4.4 accepts events with start and end times and produces SVG.

The proposed editor uses versioned JSON internally and publishes an independently defined XML equivalent. The papers leave some XML fields, defaults and version conventions unspecified. Semantic equivalence is the initial goal. Establish file compatibility separately using independently authorized samples.

| Object | Required information | Invariants |
| --- | --- | --- |
| Story | Character IDs and names, location IDs and parents, event IDs and time ranges, location and member IDs, input order | Location references are valid and acyclic. The sorted union of all event starts and ends defines interval boundaries. Empty cells represent absence. |
| Layout | Per-interval relationship trees, vertical order, adjacent alignment pairs, coordinates, location bounds and diagnostics | Lines break during absences. The layout introduces no new group memberships and can be recomputed from the input and edits. |
| Edit | Type, edit ID, character or event IDs, time range, reference object, parameters and enabled state | Edits refer to story objects. Their meaning is independent of screen zoom, canvas size and SVG element positions in the document. |
| Project | Story, explicit layout settings, ordered edits, styles, annotations and version | Preserve the automatic baseline independently. The project remains editable. SVG supports presentation and exchange. |

Reject empty intervals, duplicate IDs, unknown members, location cycles and overlapping memberships for one character. If Zhou belongs to both Dock and Patrol boat in interval 03, return the character, interval and both group IDs for correction. Never silently duplicate the character or overwrite the earlier record.

### 4.2. Four stages of automatic layout

#### 1. Relationship trees

StoryFlow §5.1 retains just the active hierarchy for each interval, from root through one or more location levels to groups and then characters. The leaves of every subtree must form a contiguous range. Compute each level’s upper and lower bounds from its leaves, then connect neighboring intervals. Stop a location’s outline when it becomes empty. During transitions, keep sibling outlines from enclosing each other.

#### 2. Ordering

StoryFlow §5.2 and Figures 4–5 aim to reduce crossings between adjacent intervals. Resolve sibling locations from the bottom up. Place the largest by membership first, then insert each remaining sibling where it adds the fewest crossings. Break ties in favor of the higher position. Keep this location order fixed throughout the remaining sweeps of the current solve.

Sweep forward and backward between neighboring intervals. Use each character’s rank in the reference interval as its weight. A group’s weight is the mean of its members’ weights. Sort siblings from the bottom of the tree upward until the crossing count stabilizes or the paper’s limit of 20 iterations is reached.

The proposed implementation counts one round trip as one iteration. Break equal scores by input order and stable ID. For new arrivals, start with input rank. Retain the feasible iteration with the fewest crossings.

For Reorder, derive precedence between the dragged character and other characters. In every interval where a pair appears together, project the constraint onto the two child branches of their lowest common ancestor. Use a priority-based topological sort, choosing among eligible branches by barycenter. For a global move across locations, combine all precedence requirements for sibling locations across intervals and compute a consistent location order. If they form a cycle, identify the conflicting chain. Drag constrains only the selected intervals. If a local move would reverse the fixed location order, suggest Reorder.

#### 3. Alignment

StoryFlow §5.3, Equations 1–4 and Figure 6 give two ordered columns of groups, L and R, from adjacent intervals. Let their lengths be m and n. Find a noncrossing matching with a weighted longest common subsequence. Number i and j from 1 and initialize the first row and column of the dynamic programming table to zero.

```text
sim(i,j) = straight(Lᵢ,Rⱼ) + 0.1 × (1 − |i/m − j/n|)
D[i,j]   = max(D[i−1,j], D[i,j−1], D[i−1,j−1] + sim(i,j))
```

The function `straight` counts the largest number of shared characters whose lines can be made horizontal by shifting the groups relative to one another.

**Independent derivation.** With uniform spacing, count the frequency of each shared character’s rank in the left group minus its rank in the right group. The highest frequency gives the maximum number that can align. For [Qing, Man, Zhou] and [Man, Zhou, Qing], the differences are −2, 1 and 1, respectively. Man and Zhou can both align.

After backtracking the group matches, impose equal heights only for characters at the chosen displacement. Groups with no shared characters supply no equalities. For nonuniform spacing, compare actual offsets within groups. Break displacement ties by smallest absolute value, then smallest signed value. In backtracking, favor a diagonal step with a valid alignment, then an upward step, then a leftward step.

**Indexing ambiguity.** Figure 6 shows two row groups and three column groups. The first pair can align one character. With one-based indices, Equation 3 gives 1 + 0.1 × (1 − |1/2 − 1/3|) ≈ 1.0833. The figure shows 1.1, consistent with zero-based indices. The first release follows the one-based formula and recurrence. Pin that convention in tests and compare the zero-based alternative in a separate sensitivity check.

#### 4. Compaction

StoryFlow §5.4 and Equation 5 fix the chosen order and alignments. Let y increase downward and let w denote the layout’s base stroke width. Create variables only for occupied cells. The first sum covers consecutive appearances of a character. Use β = 1 as in the paper’s example.

```text
minimize               Σ (y[a,t+1] − y[a,t])² + β Σ y[a,t]²
aligned                y[a,t+1] = y[a,t]
adjacent, same group   y[lower,t] − y[upper,t] = 3w
adjacent, other group  y[lower,t] − y[upper,t] ≥ 9w
```

Let the solution center itself about zero during optimization, then translate the whole layout into the viewport. Compaction is a convex quadratic program (QP) with linear constraints. Its optimality applies to the chosen discrete order and alignments. Ordering itself is heuristic.

Expose the paper’s typical spacings as parameters. Changing a single character’s visual stroke width does not change w. To bundle a group, set its internal spacing to zero, choose band width by membership and reserve clearance between bands. If an existing equal-height constraint conflicts with a local bundle, recompute the affected automatic alignments first.

### 4.3. Preserving author intent

- **Shift.** Translate iStoryline Equation 2 into constraints on group boundaries. To place P below Q, require min y(P) ≥ max y(Q) + δ for a positive minimum clearance δ. Exclude automatic alignments that conflict with the move and pass the inequality to compaction. If the fixed order within an interval contradicts the request, ask the designer to change the order first.
- **Space.** Use the first stroke to choose an interval range and the upper and lower boundaries. The direction of the second stroke widens or narrows the gap. Preview the target spacing during the drag. Replace the default distance for the selected gap or penalize deviations from the target, retaining a minimum to prevent overlap. Fix story coordinates outside the range and smooth the transitions at its boundaries. If an automatic equality conflicts, return to alignment and release only the conflicting automatic matches. The paper does not specify how stroke length maps to distance. Test sensitivity independently.
- **Redraw.** Sample the stroke at fixed times to obtain O. Let P₀ be the original control points. Following iStoryline Equation 3, minimize Σ‖P−O‖² + 0.1 Σ‖P−P₀‖², then smooth with a cubic spline. Pin both endpoints, keep time monotone and check for overshoot. If a drawn path conflicts with event membership, preview a feasible alternative.
- **Twine and Connect.** Replace only the rendered paths within the selected range. Join smoothly to the base lines at both ends. Keep the original interval coordinates and participant IDs, and export styling and symbols independently. If a reorder separates previously adjacent participants, flag the symbol for review.
- **Conflicts and undo.** Preserve input facts and the location hierarchy first, then honor confirmed user constraints, then optimize the automatic objectives. Release conflicting automatic alignments before changing explicit edits. If two explicit edits disagree, retain the last feasible layout and identify the conflicting edits, characters and intervals. Each completed gesture should take one undo action. iStoryline §6 reports unexpected changes from Shifting, which motivates previewing the scope of a global change.

The gesture interpretation, tie-breaking rules, conflict priorities and state management above are independent design choices.

## 5. Proposed technology and runtime

**Start with a desktop browser and a local layout service.** Ordering and alignment need inspectable intermediate results. Compaction needs a sparse QP solver with verifiable residuals. Isolate the numerical core in a Python package and keep gesture feedback and vector rendering in the browser. This requires a local process. If single-file offline operation becomes a priority, evaluate WebAssembly against the same inputs, outputs and tests.

| Layer | Proposed tools | Rationale |
| --- | --- | --- |
| Editor | TypeScript in strict mode, React, Vite, Zustand | Represent edits as typed commands and separate transient gestures from committed state. Store commands and necessary snapshots for undo. |
| Drawing | Native SVG, Pointer Events, D3 scale and zoom modules | Vector paths support selection, layering and export. Transparent hit areas make thin lines easier to select. Start with bundling and viewport clipping for dense data. |
| Layout | Python, NumPy, SciPy sparse, OSQP | Implement hierarchical ordering, weighted dynamic programming and constraint generation independently. A general-purpose solver finds continuous coordinates and reports feasibility and residuals. |
| Process boundary | FastAPI, Pydantic, separate worker process | Bind the local service to loopback. Attach a revision to each request and return diagnostics and intermediate results. Offload expensive computation and discard stale responses. |
| Files | JSON Schema, defusedxml, IndexedDB, SVG | Support local autosave and import/export. Replay projects and open presentation graphics outside the application. |
| Testing | pytest, Hypothesis, Vitest, Playwright | Test numerical properties, command replay, browser gestures and exported files separately. |

**A drag from start to finish.** On pointer down, identify the character or group and record the selection and current revision. Update the preview on each animation frame. On release, send a solve request only for commands that affect layout. The service can reuse intermediate results for validated inputs and shared prefixes of the edit history. Replace the committed chart only when the response revision is current and its residuals meet tolerance. Fit local curves and draw relationship symbols in the browser. Save the version and parameters with the project so replay is independent of service caches.

**Proposed interface.** The core exposes `layout(story, edits, settings)`. The local `POST /layout` request also carries `revision`. A successful response includes `order, alignments, y, bounds, metrics, revision`. An unsuccessful response includes `conflictingEditIds, actorIds, intervals, reason, revision`. Geometry uses story coordinates. Display scale is a separate transform.

**Published choices and our rationale.** StoryFlow §5.4 mentions MOSEK. iStoryline §4.4 describes Vue.js, Nancy, C# and XML-to-SVG interaction. Those details come exclusively from the papers. This proposal independently selects OSQP, Python and the browser stack. To prevent numerical noise from inflating wiggle counts, check the largest equality residual and spacing violation after each solve. Retry with tighter tolerances if needed.

## 6. Implementation and acceptance plan

| Stage | Deliverable | Pass criteria |
| --- | --- | --- |
| A. Headless layout | Import the original fixture and produce order, alignments, coordinates and static SVG. | Pass the numerical, hierarchy and absence checks below. Identical inputs, parameters, version and initial order yield the same discrete decisions. |
| B. Explore | Four StoryFlow operations and location outlines. | Adding or removing data rebuilds the trees correctly. Drag is local, Straighten satisfies the equalities and Bundle is reversible. Readers can identify when a character joins and leaves each group. |
| C. Create | Five high-level interactions, styling, undo and export. | Replay all ten cases in Section 3. History replay matches a saved and reopened file. Authors may deliberately add crossings, wiggles and empty space. |
| D. Comparative evaluation | A fixed environment, inputs, action logs and results table. | Report baseline quality, interaction latency, the scope of edits and failure cases separately. Test narrative comprehension independently of layout scores. |

### Tests to define before building the interface

1. **Ordering.** Reconstruct the two-frame, four-character example from StoryFlow Figure 5. The reference order is [a,b,c,d]. The other frame begins with [d,c] [b,a]. Ordering within groups gives [c,d] [a,b]. Ordering the groups gives [a,b] [c,d]. Crossing counts should progress through **6 → 4 → 0**.
2. **Alignment.** Verify `straight = 2` in the three-character displacement example in Section 4. For small inputs with at most four groups per side, enumerate all monotone matchings and compare the optimum with dynamic programming. Empty frames produce no alignments.
3. **Compaction.** Use one frame with groups [Qing, Man] and [Zhou], and w = 1. The first gap is 3 and the second at least 9. The optimal centered coordinates should be **−5, −2, 7**. Check solver status before measuring residuals. The suggested maximum constraint violation across tests is 0.0001w.
4. **Semantics.** Test two groups at one location, sibling locations, a character leaving and returning, and overlapping memberships in one interval. Check group spacing, the absence of false contour containment, a break in the character line and rejection of invalid input, respectively.
5. **Local and global changes.** Place two characters together for three intervals. Compare Drag in interval 02 with Reorder across all three intervals. Check where each precedence constraint applies. Then request conflicting global orders and verify that the previous chart remains usable.
6. **Authoring replay.** In Fog Harbor, use Space, add an annotation, apply Twine, undo, save and reopen. Compare the gaps in 03–04 with those before and after the range. Only the spacing command should trigger a layout request. The exported label should remain legible.
7. **Asynchronous updates.** Deliver an older response last and issue undo while a solve is pending. Neither case may allow stale results to overwrite the new chart. A conflict between Reorder and Shift should identify the responsible constraints.

### Metrics and comparability

For the automatic layout, count crossings as inversions among characters present in both adjacent intervals. Count a wiggle when |Δy| exceeds tolerance within a continuous appearance. Also record ΣΔy², the maximum chart height, total excess spacing by group and elapsed time per stage. Count before drawing symbols and styles. Report bundling separately.

For authored layouts, also report the fraction of user constraints satisfied, displacement outside the selection, the rate of canceled edits and export consistency. Ask readers of both versions who left port first and who shared the boat. Ask readers of the authored version when radio contact was lost to test the annotation.

The numbers below are **published results from StoryFlow §7.1, Table 1**. Table 2 also shows the effect of initial order. Comparing these values directly requires the same data, preprocessing, initial order and counting conventions. Independent fixtures measure this implementation and cannot establish reproduction of the paper’s benchmark results.

| Dataset | Characters × frames | Crossings | Wiggles | Reported runtime |
| --- | ---: | ---: | ---: | ---: |
| Star Wars | 14 × 50 | 48 | 82 | 0.16 s |
| Inception | 8 × 71 | 23 | 88 | 0.16 s |
| The Matrix | 14 × 42 | 14 | 54 | 0.16 s |
| MID | 79 × 523 | 1,267 | 831 | 0.60 s |

iStoryline §8 describes a desktop prototype intended for fewer than 15 characters. Evaluate small-scale authoring separately from exploration of large stories. On a specified test machine, use the original fixture and a synthetic 14-character, 50-frame story. Record the first solve, then the median and 95th percentile of 30 warm runs per story. The proposed targets are a preview frame time of at most 16.7 ms and a 95th-percentile delay of at most 300 ms from release to a usable layout. These are design targets. For large samples, measure bundling and expansion separately and identify whether ordering, optimization, transfer or SVG rendering dominates.

<a id="sources"></a>

## 7. Sources and video timestamps

### StoryFlow

Shixia Liu, Yingcai Wu, Enxun Wei, Mengchen Liu and Yang Liu. *StoryFlow: Tracking the Evolution of Stories*. IEEE TVCG 19(12), 2436–2445, 2013. [Paper](https://www.shixialiu.com/publications/storyflow/paper.pdf) · [DOI](https://doi.org/10.1109/TVCG.2013.196) · [Publication page](https://www.shixialiu.com/publications/storyflow/index.html) · [Demo video, approximately 03:41](https://www.shixialiu.com/publications/storyflow/video.mp4)

- **00:00–00:49** introduces story complexity, character lines in *Inception*, spacing within and between groups, and nested location contours.
- **00:50–01:34** shows adding and removing characters, dragging, straightening and progressively expanding a bundle. At 01:15–01:20, straightening the blue line moves neighboring lines too.
- **01:34–03:07** demonstrates highlighting, zooming, tracking and layout comparison with *Jurassic Park*, *Inception*, *Star Wars* and *The Matrix*.
- **03:08–03:41** compares hierarchies in *King Lear*, shows a large Italian travel forum example and closes the presentation.

### iStoryline

Tan Tang, Sadia Rubab, Jiewen Lai, Weiwei Cui, Lingyun Yu and Yingcai Wu. *iStoryline: Effective Convergence to Hand-drawn Storylines*. IEEE TVCG 25(1), 769–778, January 2019, VIS 2018. [Paper](https://pure.rug.nl/ws/files/81367771/08440828.pdf) · [DOI](https://doi.org/10.1109/TVCG.2018.2864899) · [Supplementary material](https://istoryline.github.io/) · [Main video, approximately 03:23](https://istoryline.github.io/img/iStoryline.mp4)

- **00:00–01:15** covers the panels, canvas, toolbar, data loading, visibility, colors and line widths, shape rotation, labels and overall appearance.
- **01:16–02:19** demonstrates the five gestures in sequence. The individual clips below isolate each one.
- **02:20–03:23** follows the Narnia example through Arrangement → Placement → Creation → Embellishment. The final color adjustments play at increased speed.

| Supplementary clip | Approximate duration | What to observe |
| --- | ---: | --- |
| [Shifting](https://istoryline.github.io/img/interactions/shifting.mp4) | 12 s | Dropping a whole line changes the order in other intervals. |
| [Bending](https://istoryline.github.io/img/interactions/bending.mp4) | 13 s | The designer drags different groups in sequence. Two lines rise together at the end. |
| [Scaling](https://istoryline.github.io/img/interactions/scaling.mp4) | 15 s | The designer adjusts two ranges. The upper baseline stays fixed and several lines below dip twice. |
| [Curving](https://istoryline.github.io/img/interactions/curving.mp4) | 16 s | Committing the blue target stroke turns a steep drop into a more gradual transition. |
| [Twining](https://istoryline.github.io/img/interactions/twining.mp4) | 12 s | The designer selects characters, then marks the length in red. Only the selected range on the right is intertwined. |

**Review method and gaps.** We checked the papers’ text, equations, figures and tables. We sampled frames across the full duration of each main video at roughly two-second intervals and across each short clip at roughly one-second intervals. For key actions, we increased sampling to two or three frames per second and checked the on-screen captions. Timestamps are rounded to transitions in the videos. The Vimeo player reported the supplementary VIS [teaser](https://vimeo.com/289785328) and [talk](https://vimeo.com/299869127) as unavailable during the review. Neither was viewed or used as evidence.
