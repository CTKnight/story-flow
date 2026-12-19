"""StoryFlow layout with iStoryline constraints, in baseline-width units.

Only the public design and original fixtures are needed to reproduce this
implementation. Solver results are numeric story coordinates, independent of
view transforms, embellishments and geometry drawn by the renderer.
"""
from collections import defaultdict, deque
from dataclasses import dataclass
from functools import lru_cache
import json
from math import sqrt
from time import perf_counter

import numpy as np
import osqp
from scipy import sparse

from .alignment import align
from .order import Conflict, frames, order_frames, overlaps, total_crossings


@dataclass(frozen=True)
class Rule:
    """y[v] - y[u] >= d, or equality if exact. Variable -1 is the origin."""
    u: int
    v: int
    d: float
    exact: bool = True
    edit: dict | None = None


def _accept(graph, potential, rule):
    """Incrementally check difference constraints and return a conflict cycle.

    The old graph is feasible. Only a positive-length path returning to the
    new edge's tail can break feasibility. Undo changes on failure so a single
    automatic match can be dropped without sacrificing independent matches.
    """
    saved = {}
    arcs = [(rule.u, rule.v, rule.d)]
    if rule.exact:
        arcs.append((rule.v, rule.u, -rule.d))
    for source, target, distance in arcs:
        back = {}
        queue = deque([(source, target, distance, rule)])
        while queue:
            u, v, d, why = queue.popleft()
            value = potential[u] + d
            if value <= potential[v] + 1e-8:
                continue
            if v == source:
                for k, old in saved.items():
                    potential[k] = old
                conflict = [why]
                while u != source:
                    u, why = back[u]
                    conflict.append(why)
                return conflict
            saved.setdefault(v, potential[v])
            potential[v] = value
            back[v] = (u, why)
            queue.extend((v, w, gap, edge) for w, gap, edge in graph[v])
    for u, v, d in arcs:
        graph[u].append((v, d, rule))
    return []


def _substitution(n, rules):
    """Substitute exact distances before solving.

    Each connected component of the equality graph moves as a rigid unit.
    Write y = U z + offset, with one free height per component. The component
    containing the origin has no free height. This keeps long equalities exact
    and avoids ill-conditioning on long storylines with many aligned frames.
    """
    adjacency = [[] for _ in range(n+1)]
    for r in rules:
        if r.exact:
            adjacency[r.u].append((r.v, r.d))
            adjacency[r.v].append((r.u, -r.d))
    offset = np.zeros(n+1)
    labels = np.full(n+1, -2)
    count = 0
    for root in range(-1, n):
        if labels[root] != -2:
            continue
        labels[root] = -1 if root == -1 else count
        count += int(root != -1)
        stack = [root]
        while stack:
            u = stack.pop()
            for v, d in adjacency[u]:
                if labels[v] == -2:
                    offset[v] = offset[u] + d
                    labels[v] = labels[u]
                    stack.append(v)
    rows = np.flatnonzero(labels[:-1] >= 0)
    U = sparse.csc_matrix((np.ones(len(rows)), (rows, labels[rows])), shape=(n, count))
    return U, offset[:-1]


def _solve(P, rules, linear_term=0):
    """Solve the sparse reduced QP, then verify every original constraint."""
    n = P.shape[0]
    U, origin = _substitution(n, rules)
    cost = sparse.triu(U.T @ P @ U, format="csc")
    linear = U.T @ (P @ origin + linear_term)
    rows, cols, data = [], [], []
    for i, rule in enumerate(rules):
        for column, sign in ((rule.u, -1.), (rule.v, 1.)):
            if column != -1:
                rows.append(i)
                cols.append(column)
                data.append(sign)
    matrix = sparse.csc_matrix((data, (rows, cols)), shape=(len(rules), n))
    lower = np.array([r.d for r in rules])
    upper = np.array([r.d if r.exact else np.inf for r in rules])
    constraints = (matrix @ U).tocsr()
    constraints.eliminate_zeros()
    active = np.flatnonzero(np.diff(constraints.indptr))
    A = constraints[active].tocsc()
    lo = (lower - matrix @ origin)[active]
    hi = (upper - matrix @ origin)[active]
    status = "residual too large"
    for tolerance in (1e-8, 1e-10):
        y = origin
        if U.shape[1]:
            qp = osqp.OSQP()
            qp.setup(P=cost, q=linear, A=A, l=lo, u=hi,
                     eps_abs=tolerance, eps_rel=tolerance, verbose=False,
                     max_iter=30000, polishing=bool(len(active)))
            result = qp.solve(raise_error=False)
            status = result.info.status
            if result.info.status_val not in (1, 2) or not np.isfinite(result.x).all():
                continue
            y = origin + U @ result.x
        actual = matrix @ y
        residual = float(max((lower-actual).max(initial=0), (actual-upper).max(initial=0)))
        if residual <= 1e-5:
            return y, residual
    raise ValueError(f"Compaction missed the required tolerance ({status}). Check the edit range and spacing.")


def _hessian(n, continuations, beta):
    # The squared differences produce a graph Laplacian.
    terms = [(u, v) for u, v in continuations.values()]
    rows = np.repeat(np.arange(len(terms)), 2)
    cols = [k for pair in terms for k in pair]
    D = sparse.csc_matrix((np.tile([-1., 1.], len(terms)), (rows, cols)),
                          shape=(len(terms), n))
    return 2 * (D.T @ D + beta * sparse.eye(n))


def _within_gap(frame, a, b, bundles, inner, outer):
    first, second = frame.session(a), frame.session(b)
    if first == second:
        return (0. if first in bundles else inner), True
    padding = sum((sqrt(len(frame.members["session", s])) - 1) / 2
                  for s in (first, second) if s in bundles)
    return outer + padding, False


def _bend_rules(tree, order, index, edit, width):
    upper, lower = edit["sessionId"], edit["referenceId"]
    if edit["direction"] == "down":
        upper, lower = lower, upper
    above, below = [], []
    for t, frame in enumerate(tree):
        for sid, target, last in ((upper, above, -1), (lower, below, 0)):
            members = [a for a in order[t] if frame.session(a) == sid]
            if members:
                target.append((t, members[last]))
    for t, a in above:
        for j, b in below:
            if t == j and order[t].index(a) >= order[t].index(b):
                raise Conflict(
                    f"The shift conflicts with the order in {tree[t].time['id']}. Reorder the groups first.",
                    [edit] + [r[0] for locks in tree[t].locks.values()
                              for why in locks.values() for r in why],
                    [a, b], [tree[t].time["id"]])
            yield Rule(index[t, a], index[j, b], edit.get("distance", width)/width,
                       False, edit)


def _target_gap(frame, row, edit):
    if edit.get("upperActorId") and edit.get("lowerActorId"):
        a, b = edit["upperActorId"], edit["lowerActorId"]
        if a not in row or b not in row:
            return None
    else:
        top = [a for a in row if frame.contains(edit["upperLocationId"], a)]
        bottom = [a for a in row if frame.contains(edit["lowerLocationId"], a)]
        if not top or not bottom:
            return None
        a, b = top[-1], bottom[0]
    if row.index(a) + 1 != row.index(b):
        raise Conflict(f"To adjust this gap, place {a} directly above {b} in {frame.time['id']}.",
                       [edit], [a, b], [frame.time["id"]])
    return a, b


def _compact(tree, order, edits, settings, automatic, bundles):
    width = settings.get("baseLineWidth", 4)
    inner = settings.get("innerGapFactor", 3)
    outer = settings.get("outerGapMinFactor", 9)
    cells = [(t, a) for t, row in enumerate(order) for a in row]
    index = {cell: i for i, cell in enumerate(cells)}
    links = {(t, a): (index[t, a], index[t+1, a]) for t, a in cells
             if (t+1, a) in index and tree[t].time["end"] == tree[t+1].time["start"]}
    P = _hessian(len(cells), links, settings.get("beta", 1.))
    # An optional authoring layer: each session specifies its preferred top row.
    # Soft goals remain movable by new manual constraints. Ranks are in inner
    # spacings, so changing line width still scales the composition.
    slots = next((e["slots"] for e in reversed(edits) if e["type"] == "placement"), None)
    linear_term = 0
    if slots:
        desired = np.zeros(len(cells))
        for t, row in enumerate(order):
            ranks = defaultdict(int)
            for actor in row:
                sid = tree[t].session(actor)
                desired[index[t, actor]] = (slots[sid] + ranks[sid]) * inner
                if sid not in bundles:
                    ranks[sid] += 1
        strength = 10000
        P = P + (2 * strength) * sparse.eye(len(cells))
        linear_term = -2 * strength * desired
        automatic = [k for k in automatic if desired[links[k][0]] == desired[links[k][1]]]
    straight = {e["actorId"]: e for e in edits if e["type"] == "straighten"}
    hard = [Rule(u, v, 0., True, straight[a]) for (t, a), (u, v) in links.items()
            if a in straight]
    for edit in edits:
        if edit["type"] == "bend":
            hard.extend(_bend_rules(tree, order, index, edit, width))
    selected = [pair for pair in automatic if pair[1] not in straight]
    residual = 0.
    movement = 0.
    checks = []
    for frame, row in zip(tree, order):
        if frame.locks:
            rank = {actor: i for i, actor in enumerate(row)}
            for locks in frame.locks.values():
                for reasons in locks.values():
                    checks.extend(rank[a] < rank[b] for _, a, b, _ in reasons)
    y = None
    for scale in [None] + [e for e in edits if e["type"] == "scaleGap"]:
        rules = hard.copy()
        targets, fixed, requested = {}, [], []
        if scale:
            for t, frame in enumerate(tree):
                if overlaps(scale, frame):
                    pair = _target_gap(frame, order[t], scale)
                    if pair:
                        targets[t] = pair
            if not targets:
                raise Conflict("Both sides of the gap must appear together in the selected range.", [scale],
                               intervals=[f.time["id"] for f in tree if overlaps(scale, f)])
        for t, row in enumerate(order):
            if scale and t not in targets and scale.get("freezeOutside", True):
                fixed.extend(index[t, a] for a in row)
            for a, b in zip(row, row[1:]):
                u, v = index[t, a], index[t, b]
                gap, exact = _within_gap(tree[t], a, b, bundles, inner, outer)
                if scale:
                    # Treat the pieces on either side as rigid stacks. The
                    # previous solution is the ruler, including earlier scales.
                    safety = 1.1 if exact else inner + 1. + (gap - outer)
                    old = float(y[v]-y[u])
                    gap = old
                    if targets.get(t) == (a, b):
                        if exact and tree[t].session(a) in bundles:
                            conflict = [e for e in edits if e["type"] == "bundle"
                                        and e["sessionId"] == tree[t].session(a)]
                            raise Conflict("Expand the bundle before adjusting its spacing.", [scale, *conflict], [a,b],
                                           [tree[t].time["id"]])
                        proposed = old * scale["factor"]
                        requested.append((u, v, proposed))
                        gap = max(min(safety, old), proposed)
                    exact = True
                rules.append(Rule(u, v, gap, exact, scale))
        rules.extend(Rule(-1, k, float(y[k]), True, scale) for k in fixed)
        graph = defaultdict(list)
        potential = [0.] * (len(cells)+1)
        for rule in rules:
            cycle = _accept(graph, potential, rule)
            if cycle:
                involved = [cells[k] for r in cycle for k in (r.u, r.v) if k != -1]
                ids = [tree[t].time["id"] for t, _ in involved]
                causing = [r.edit for r in cycle if r.edit]
                causing.extend(e for e in edits if e["type"] in ("drag", "shift", "bundle"))
                raise Conflict("Alignment, order or spacing constraints conflict. Disable the conflicting edits and retry.",
                               causing, [a for _, a in involved], ids)
        kept = []
        for pair in selected:
            candidate = Rule(*links[pair], 0.)
            if not _accept(graph, potential, candidate):
                kept.append(pair)
                rules.append(candidate)
        selected = kept
        previous = y
        y, residual = _solve(P, rules, linear_term)
        # Measure the original requests too. A safe, clamped spacing can
        # satisfy the QP while falling short of the requested scale factor.
        checks.extend(abs(y[v]-y[u]-gap) <= 1e-4 for u, v, gap in requested)
        if fixed:
            movement = max(movement, float(np.max(abs(y[fixed] - previous[fixed]))))
            y[fixed] = previous[fixed]  # preserve exact values across JSON replay
    for rule in hard:
        diff = y[rule.v] - y[rule.u] - rule.d
        checks.append(abs(diff) <= 1e-4 if rule.exact else diff >= -1e-4)
    if bundles:
        for t, frame in enumerate(tree):
            for session in bundles:
                actors = frame.members.get(("session", session), [])
                if actors:
                    checks.append(np.ptp([y[index[t, a]] for a in actors]) <= 1e-4)
    alignments = [{"left": t, "right": t+1, "actorId": a, "source": "straighten"}
                  for t, a in links if a in straight]
    alignments += [{"left": t, "right": t+1, "actorId": a, "source": "auto"}
                   for t, a in selected]
    coords = [{a: round(float(y[index[t,a]] * width), 8) for a in row}
              for t, row in enumerate(order)]
    delta = [(y[v]-y[u]) * width for u, v in links.values()]
    extra = sum(max(0., coords[t][b] - coords[t][a] - outer * width)
                for t, row in enumerate(order) for a,b in zip(row, row[1:])
                if tree[t].session(a) != tree[t].session(b))
    metrics = {
        "crossings": total_crossings(order),
        "wiggles": sum(1 for d in delta if abs(d) > width * 1e-4),
        "squaredMovement": float(sum(d*d for d in delta)),
        "height": float((y.max(initial=0)-y.min(initial=0)) * width),
        "extraGap": float(extra),
        "bundles": len(bundles),
        "droppedAlignments": len(automatic) - len(selected) -
            sum(1 for _, a in automatic if a in straight),
        "maxViolation": residual * width,
        "outsideMovement": movement * width,
        "userConstraints": len(checks),
        "constraintSatisfaction": float(sum(checks) / len(checks)) if checks else None,
    }
    return coords, alignments, metrics


def _bounds(tree, coords):
    bounds = []
    for f, y in zip(tree, coords):
        current = {}
        for (kind, loc), actors in f.members.items():
            if kind == "location":
                values = [y[a] for a in actors]
                current[loc] = {"top": min(values), "bottom": max(values)}
        bounds.append(current)
    return bounds


@lru_cache(maxsize=12)
def _ordered(story_key, locks_key, locations_key):
    story = json.loads(story_key)
    tree = frames(story)
    constraints = json.loads(locks_key)
    slots = next((e["slots"] for e in reversed(constraints) if e["type"] == "placement"), None)
    order, rounds = order_frames(story, tree, constraints,
                                 {"locationChildOrder": json.loads(locations_key)}, slots)
    return tree, order, rounds


@lru_cache(maxsize=16)
def _aligned(keys, bundles, inner):
    tree, order, _ = _ordered(*keys)
    return align(tree, order, bundles, inner)


def layout(story: dict, edits: list[dict], settings: dict):
    """Calculate a replayable layout. No mutation of project or input edits."""
    start = perf_counter()
    live = [e for e in edits if e.get("enabled", True) and e["type"] in (
        "shift", "drag", "straighten", "bundle", "bend", "scaleGap", "placement")]
    locks = [e for e in live if e["type"] in ("shift", "drag", "placement")]
    keys = tuple(json.dumps(obj, ensure_ascii=False, sort_keys=True) for obj in
                 (story, locks, settings.get("locationChildOrder", {})))
    tree, order, rounds = _ordered(*keys)
    ordered = perf_counter()
    bundles = frozenset(e["sessionId"] for e in live if e["type"] == "bundle")
    pairs = _aligned(keys, bundles, settings.get("innerGapFactor", 3))
    aligned = perf_counter()
    y, alignments, metrics = _compact(tree, order, live, settings, pairs, bundles)
    bounds = _bounds(tree, y)
    solved = perf_counter()
    metrics["rounds"] = rounds
    metrics["timingMs"] = {"order": (ordered-start)*1000, "alignment": (aligned-ordered)*1000,
                            "compaction": (solved-aligned)*1000, "total": (solved-start)*1000}
    return {"order": [row.copy() for row in order], "alignments": alignments,
            "y": y, "bounds": bounds, "metrics": metrics}
