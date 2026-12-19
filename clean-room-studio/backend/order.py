"""Active relationship trees and constrained crossing reduction (StoryFlow §5.1–2).

Locations, sessions and actors each have their own identifier namespace. A
branch is named by (kind, id), including the virtual parent above the root.
"""
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from graphlib import CycleError, TopologicalSorter
from heapq import heappop, heappush

Node = tuple[str, str]
ROOT = ("virtual", "")
Edge = tuple[Node, Node]


class Conflict(ValueError):
    def __init__(self, reason, edits=(), actors=(), intervals=()):
        super().__init__(reason)
        self.conflictingEditIds = list(dict.fromkeys(e["id"] for e in edits if "id" in e))
        self.actorIds = list(dict.fromkeys(actors))
        self.intervals = list(dict.fromkeys(intervals))


@dataclass
class Frame:
    time: dict
    paths: dict[str, tuple[Node, ...]] = field(default_factory=dict)
    children: dict[Node, list[Node]] = field(default_factory=dict)
    members: dict[Node, list[str]] = field(default_factory=dict)
    locks: dict[Node, dict[Edge, list]] = field(default_factory=lambda: defaultdict(dict))

    def session(self, actor):
        return self.paths[actor][-2][1]

    def contains(self, location, actor):
        return ("location", location) in self.paths[actor]

    def insert(self, session, ancestors):
        branch = ancestors + (("session", session["id"]),)
        for actor in session["actorIds"]:
            if actor in self.paths:
                raise Conflict(
                    f'{actor} belongs to both groups {self.session(actor)} and {session["id"]} '
                    f'in interval {self.time["id"]}.',
                    actors=[actor], intervals=[self.time["id"]],
                )
            path = self.paths[actor] = branch + (("actor", actor),)
            for parent, child in zip(path, path[1:]):
                if child not in self.members:
                    self.children.setdefault(parent, []).append(child)
                    self.members[child] = []
                self.members[child].append(actor)


def frames(story):
    parents = {l["id"]: l["parentId"] for l in story["locations"]}
    paths = {}
    for loc in parents:
        chain = []
        while loc is not None:
            if ("location", loc) in chain:
                raise ValueError(f"The location hierarchy has a cycle at {loc}.")
            chain.append(("location", loc))
            loc = parents[loc]
        paths[chain[0][1]] = (ROOT, *reversed(chain))
    result = [Frame(t) for t in story["intervals"]]
    for group in story["sessions"]:
        for frame in result:
            if group["start"] <= frame.time["start"] < group["end"]:
                frame.insert(group, paths[group["locationId"]])
    return result


def crossings(left, right):
    """Inversions in the permutation restricted to actors present in both frames."""
    positions = {a: i + 1 for i, a in enumerate(left)}
    tree = [0] * (1 + len(left))
    seen = total = 0
    for actor in right:
        index = positions.get(actor)
        if not index:
            continue
        total += seen
        k = index
        while k:
            total -= tree[k]
            k -= k & -k
        while index < len(tree):
            tree[index] += 1
            index += index & -index
        seen += 1
    return total


def total_crossings(order):
    return sum(crossings(a, b) for a, b in zip(order, order[1:]))


def _topological(nodes, locks, weight):
    """Kahn's algorithm with barycenters as priorities and stable input ties."""
    if not locks:
        return sorted(nodes, key=weight)
    incoming = {k: [] for k in nodes}
    for a, b in locks:
        incoming[b].append(a)
    ts = TopologicalSorter(incoming)
    try:
        ts.prepare()
    except CycleError as exc:
        chain = exc.args[1]
        reasons = [reason for arc in zip(chain, chain[1:]) for reason in locks[arc]]
        manual = any(edit["type"] == "drag" for edit, *_ in reasons)
        advice = ". Use Reorder to swap fixed locations." if manual and any(
            n[0] == "location" for n in chain
        ) else ". Adjust or disable the conflicting edits."
        raise Conflict(
            "Ordering constraints form a cycle through " + " → ".join(n[1] for n in chain) + advice,
            [r[0] for r in reasons], [a for r in reasons for a in r[1:3]],
            [r[3] for r in reasons],
        ) from None
    by_input = {n: i for i, n in enumerate(nodes)}
    result, queue = [], []
    while ts.is_active():
        for node in ts.get_ready():
            heappush(queue, (weight(node), by_input[node], node))
        chosen = heappop(queue)[2]
        result.append(chosen)
        ts.done(chosen)
    return result


def overlaps(edit, frame):
    return edit["start"] < frame.time["end"] and edit["end"] > frame.time["start"]


def _project(frames, edits):
    """An ordered leaf pair constrains just the two branches below its LCA."""
    global_locks = defaultdict(dict)
    local = set()
    for edit in edits:
        target = edit["actorId"]
        pairs = [(a, target) for a in edit.get("above", [])]
        pairs += [(target, a) for a in edit.get("below", [])]
        for i, frame in enumerate(frames):
            if edit["type"] == "drag" and not overlaps(edit, frame):
                continue
            for a, b in pairs:
                if a not in frame.paths or b not in frame.paths:
                    continue
                if a == b:
                    raise Conflict("A character cannot precede itself.", [edit], [a], [frame.time["id"]])
                left, right = frame.paths[a], frame.paths[b]
                k = next(k for k, (x, y) in enumerate(zip(left, right)) if x != y)
                parent, arc = left[k-1], (left[k], right[k])
                if edit["type"] == "drag":
                    local.add(i)
                reason = (edit, a, b, frame.time["id"])
                frame.locks[parent].setdefault(arc, []).append(reason)
                if edit["type"] == "shift" and left[k][0] == right[k][0] == "location":
                    global_locks[parent].setdefault(arc, []).append(reason)
    return global_locks, local


def _flatten(frame, priorities, reference=None, locked=True):
    ranks = {a: i for i, a in enumerate(reference or [])}
    initial = {a: i for i, a in enumerate(frame.paths)}

    def visit(parent):
        children = frame.children.get(parent, [])
        if not children:
            return [parent[1]] if parent[0] == "actor" else []
        if len(children) == 1:
            return visit(children[0])

        def weight(node):
            group = frame.members[node]
            return sum(ranks.get(a, initial[a]) for a in group) / len(group)

        locks = frame.locks.get(parent, {}).copy() if locked else {}
        locations = [child for child in priorities.get(parent, ()) if child in frame.members]
        for u, v in zip(locations, locations[1:]):
            locks.setdefault((u, v), [])
        if len(locations) == len(children) and not frame.locks.get(parent):
            ordered = locations
        else:
            ordered = _topological(children, locks, weight)
        return [a for child in ordered for a in visit(child)]
    return visit(ROOT)


def _locations(story, frames, settings, requirements):
    siblings = defaultdict(list)
    for loc in story["locations"]:
        siblings["location", loc["parentId"]].append(("location", loc["id"]))
    size = Counter()
    depth = {}
    for frame in frames:
        for path in frame.paths.values():
            for d, node in enumerate(path[1:-2]):
                size[node] += 1
                depth[node] = d
    priorities = {k: [c for c in children if size[c]] for k, children in siblings.items()}
    for parent in sorted(priorities, key=lambda p: -depth.get(p, 0)):
        children = priorities[parent]
        if len(children) < 2:
            continue
        preset = settings.get("locationChildOrder", {}).get(parent[1], [])
        if preset:
            rank = {name: i for i, name in enumerate(preset)}
            chosen = sorted(children, key=lambda c: rank.get(c[1], len(rank)))
        else:
            # Insert the most populous subtree first. Remaining subtrees are
            # kept at the tail while comparing candidate slots. Ties go up.
            waiting = sorted(children, key=lambda c: -size[c])
            chosen = [waiting[0]]
            for i, child in enumerate(waiting[1:], 1):
                def cost(slot):
                    priorities[parent] = chosen[:slot] + [child] + chosen[slot:] + waiting[i+1:]
                    return total_crossings([_flatten(f, priorities, locked=False) for f in frames])
                chosen.insert(min(range(len(chosen)+1), key=cost), child)
        priorities[parent] = _topological(chosen, requirements.get(parent), chosen.index)
    return priorities


def _sweep(frames, priorities, initial, movable):
    rows = [_flatten(f, priorities, initial[i]) if i in movable else initial[i]
            for i, f in enumerate(frames)]
    best, score = rows.copy(), total_crossings(rows)
    last = score
    rounds = 0
    for _ in range(20):
        if not score:
            break
        rounds += 1
        for step in (1, -1):
            for i in (range(1, len(rows)) if step == 1 else range(len(rows)-2, -1, -1)):
                if i in movable:
                    rows[i] = _flatten(frames[i], priorities, rows[i-step])
            current = total_crossings(rows)
            if current < score:
                best, score = rows.copy(), current
        if current == last:
            break
        last = current
    return best, rounds


def order_frames(story, tree, edits, settings, slots=None):
    global_locks, _ = _project(tree, (e for e in edits if e["type"] == "shift"))
    priorities = _locations(story, tree, settings, global_locks)
    if slots:
        # An authored scene ordering can introduce deliberate crossings. Apply
        # hierarchy and explicit user locks before the per-scene preference.
        order = [_flatten(f, priorities, sorted(f.paths, key=lambda a: slots[f.session(a)]))
                 for f in tree]
        rounds = 0
    else:
        order, rounds = _sweep(tree, priorities, [list(f.paths) for f in tree], range(len(tree)))
    # Drag acts on its selected frames only. Keep the solved order as the
    # reference outside this region without creating any global constraints.
    _, local = _project(tree, (e for e in edits if e["type"] == "drag"))
    if local:
        order, extra = _sweep(tree, priorities, order, local)
        rounds += extra
    return order, rounds
