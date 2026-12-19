# Layout solver benchmarks

From the project directory, activate the Python environment and run `python -m backend.benchmark`. The script prints JSON with the environment versions, time spent in each stage of the first solve, layout metrics and sample counts.

| Input | First solve (ms) | Median of 30 repeats (ms) | P95 (ms) | Crossings | Wiggles | Height |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Fog Harbor, 5 characters and 6 intervals, automatic | 4.14 | 1.68 | 2.10 | 4 | 5 | 120 |
| Fog Harbor, replaying three edits | 2.89 | 2.58 | 2.94 | 4 | 8 | 192 |
| Synthetic story, 14 characters and 50 intervals, automatic | 35.96 | 13.76 | 23.63 | 1,555 | 467 | 1,032 |

**Environment.** Linux x86_64, Python 3.12.14, NumPy 2.3.5, SciPy 1.17.0 and OSQP 1.1.3. Hardware, system load and library versions affect the timings.

## Method

The benchmark loads the Python dependencies and clears the ordering and alignment caches before the first call. It then solves the same input 30 times in the same process. Each repeat reuses the first two stages and solves the quadratic program again. The script times each full `layout` call with `perf_counter` and uses NumPy’s linear interpolation for P95. It checks every repeat for exact agreement with the initial order, alignments, coordinates and location bounds.

The figures cover the solver only. They exclude HTTP, process startup, browser rendering, gesture previews and file access. See [browser verification](verification.md) for the time from pointer release to a visible update.

- **Crossings** count inversions among characters present in both adjacent intervals.
- **Wiggles** count vertical changes larger than 0.0001 times the base line width between consecutive appearances in adjacent intervals.
- **Height** is the difference between the highest and lowest track centerlines in story coordinates. The maximum constraint violation in each run was less than 0.0001 times the base line width.

## Inputs

In Fog Harbor, the gap between Tower and Patrol boat grows from 36 to 108 only in intervals 03 and 04. Coordinates elsewhere stay identical. The solver drops three automatic alignments to preserve that gap. The annotation and twining edits affect drawing only. Visual crossings caused by these edits do not count toward the solver’s crossing total.

The synthetic case uses a fixed random seed of 31. For each interval the generator shuffles the characters, creates groups of three plus one group of two, and assigns each group to one of four sibling locations. The repeated shuffling produces frequent changes in membership. This independent test case differs from the data in the papers.

## Larger input

One additional run on the same machine used `layout(synthetic(79, 523, 5), [], {})`, with `synthetic` from `backend.benchmark`. The total was 8.30 seconds, including about 1.44 seconds for ordering, 0.45 seconds for alignment and 6.41 seconds for compaction and bounds. The maximum constraint violation was about 0.000021 story units. The solver alone exceeded the interactive latency target at that scale. Browser rendering time remains unmeasured for this input.

## Conflict recovery

Requiring both “Qing above Man” and “Man above Qing” in Fog Harbor creates a cycle. In [test_api.py](../tests/test_api.py), `test_layout_roundtrip_and_conflict_recovery` checks that the service returns HTTP 409 with the request revision, both character IDs and both edit IDs. Resubmitting a feasible project restores the original coordinates.
