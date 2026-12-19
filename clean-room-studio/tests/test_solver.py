"""Original fixtures for the numerical checks in the clean-room design, §6."""
from itertools import combinations
import json
from pathlib import Path

import pytest
from hypothesis import given, settings, strategies as st

from backend.alignment import best_translation, match
from backend.order import Conflict, _flatten, crossings, frames
from backend.solver import layout


@pytest.fixture
def harbor():
    return json.loads((Path(__file__).parents[1] / "fog-harbor.json").read_text())


def scene(*frames):
    """Each frame is a list of groups. A string like 'abc' is one group."""
    return {
        "actors": [{"id": a} for a in sorted({a for f in frames for g in f for a in g})],
        "locations": [{"id": "home", "parentId": None}],
        "sessions": [{"id": f"s{t}_{i}", "actorIds": list(members), "locationId": "home",
                      "start": t, "end": t+1}
                     for t, row in enumerate(frames) for i, members in enumerate(row)],
        "intervals": [{"id": str(i), "start": i, "end": i+1} for i in range(len(frames))],
    }


def test_barycentric_pass():
    """StoryFlow Fig. 5, individual actors before sessions."""
    ref = list("abcd")
    row = frames(scene(["dc", "ba"]))[0]
    groups = [row.members["session", s] for s in ("s0_0", "s0_1")]
    within = [a for g in groups for a in sorted(g, key=ref.index)]
    combined = _flatten(row, {}, ref)
    assert within == list("cdab")
    assert combined == ref
    assert [crossings(ref, p) for p in (list(row.paths), within, combined)] == [6, 4, 0]


def test_displacements_and_ties():
    """StoryFlow Fig. 6, translation histogram and original tiebreak examples."""
    assert best_translation("abc", "bca") == (1, ["b", "c"])
    assert best_translation("ab", "ba") == (-1, ["a"])
    assert best_translation("abc", "bac") == (0, ["c"])
    assert best_translation("abc", "abc", 0, 3) == (0, ["a"])
    assert best_translation("abc", "def") == (0, [])
    assert match([], ["a"]) == (0, [])
    assert match(["a"], ["b"])[1] == []


def test_one_based_indices():
    """StoryFlow Fig. 6 differs from eq. 3. Isolate the first diagonal score."""
    # The last pair shares an actor and has equal normalized positions.
    one, pairs = match(["a", "b"], ["a", "x", "b"])
    zero, _ = match(["a", "b"], ["a", "x", "b"], base=0)
    assert pairs == [(0, 0, ["a"]), (1, 2, ["b"])]
    assert one - 1.1 == pytest.approx(1.083333333333)
    assert zero - (1 + .1*(1-abs(1/2-2/3))) == pytest.approx(1.1)


@st.composite
def partition(draw):
    actors = draw(st.lists(st.sampled_from("abcdef"), unique=True, min_size=1))
    cuts = draw(st.sets(st.integers(0, len(actors)), max_size=3))
    ends = sorted({0, len(actors)} | cuts)
    return [actors[i:j] for i, j in zip(ends, ends[1:])]


@given(partition(), partition())
@settings(max_examples=80, deadline=None)
def test_dp_exhaustive(left, right):
    """Independent brute force enumeration of all monotone matchings, §6.2."""
    m, n = len(left), len(right)

    def score(i, j):
        a, b = left[i], right[j]
        possible = [sum(0 <= k-d < len(b) and b[k-d] == x for k,x in enumerate(a))
                    for d in range(-len(b), len(a)+1)]
        return max(possible) + .1 * (1-abs((i+1)/m - (j+1)/n))

    optimum = max(sum(score(i,j) for i,j in zip(ls, rs))
                  for k in range(min(m,n)+1)
                  for ls in combinations(range(m), k) for rs in combinations(range(n), k))
    assert match(left, right)[0] == pytest.approx(optimum)


def test_qp_center_and_minimum_gap():
    """StoryFlow eq. 5 with w = 1. Two groups at the same location."""
    result = layout(scene(["ab", "c"]), [], {"baseLineWidth": 1})
    assert result["y"][0] == pytest.approx(dict(a=-5., b=-2., c=7.))
    assert result["metrics"]["maxViolation"] <= 1e-4
    assert result["bounds"][0] == {"home": {"top": -5, "bottom": 7}}


def test_absence_and_spanning_session():
    """Independent design. Empty frames break alignment and bounds."""
    story = scene(["ab"], [], [], ["ba"])
    story["sessions"][0]["end"] = 2
    result = layout(story, [{"type": "straighten", "actorId": "a"}], {})
    assert result["order"] == [list("ab"), list("ab"), [], list("ba")]
    assert not result["y"][2] and not result["bounds"][2]
    assert all(a["left"] == 0 and a["right"] == 1 for a in result["alignments"])
    assert result["y"][0]["a"] != result["y"][3]["a"]
    assert result["metrics"]["crossings"] == 0


def test_duplicate_membership():
    """StoryFlow §3. The same actor cannot belong to two groups."""
    with pytest.raises(Conflict) as exc:
        layout(scene(["ab", "bc"]), [], {})
    assert exc.value.actorIds == ["b"] and exc.value.intervals == ["0"]
    assert all(s in str(exc.value) for s in ("s0_0", "s0_1"))


def test_local_and_global_locks():
    """StoryFlow 01:00–01:12 and iStoryline eq. 1. Conflict is transactional."""
    story = scene(["ab"], ["ab"], ["ab"])
    drag = dict(id="local", type="drag", actorId="b", below=["a"], start=1, end=2)
    shift = {**drag, "type":"shift", "id":"global"}
    reverse = dict(type="shift", id="reverse", actorId="a", below=["b"])
    assert layout(story, [drag], {})["order"] == [list("ab"), list("ba"), list("ab")]
    assert layout(story, [shift], {})["order"] == [list("ba")]*3
    with pytest.raises(Conflict) as exc:
        layout(story, [shift, reverse], {})
    assert set(exc.value.conflictingEditIds) == {"global", "reverse"}
    assert set(exc.value.actorIds) == {"a", "b"}
    assert layout(story, [shift, {**reverse, "enabled":False}], {})["order"] == [list("ba")]*3
    assert layout(story, [], {})["order"] == [list("ab")]*3


def test_location_locks(harbor):
    """StoryFlow Fig. 3 and §5.2, LCA projection preserves sibling contiguity."""
    s, p = harbor["story"], harbor["settings"]
    drag = dict(type="drag", actorId="zhou", below=["qing"], start=1, end=2)
    with pytest.raises(Conflict, match="fixed locations"):
        layout(s, [drag], p)
    result = layout(s, [{**drag, "type":"shift"}], p)
    for bounds in result["bounds"][1:5]:
        assert bounds["sea"]["bottom"] < bounds["port"]["top"]
    assert "tower" not in result["bounds"][4]
    assert "sea" not in result["bounds"][5]


def test_straighten_and_bundle(harbor):
    """StoryFlow 01:12–01:34. Explicit equalities override automatic matches."""
    s, p = harbor["story"], harbor["settings"]
    line = layout(s, [{"type":"straighten", "actorId":"zhou"}], p)
    assert len({frame["zhou"] for frame in line["y"]}) == 1
    assert line["metrics"]["droppedAlignments"] > 0
    before = layout(s, [], p)
    grouped = layout(s, [{"type":"bundle", "sessionId":"t03-boat"}], p)
    assert grouped["order"] == before["order"]
    assert grouped["y"][2]["man"] == grouped["y"][2]["zhou"]
    assert grouped["y"][3]["man"] < grouped["y"][3]["zhou"]
    assert layout(s, [], p)["y"] == before["y"]


@pytest.mark.parametrize("direction, sign", [("up",-1), ("down",1)])
def test_bend_across_frames(direction, sign):
    """iStoryline eq. 2. Every member must clear the reference event."""
    s = scene(["ab"], ["ab"])
    bend = dict(type="bend", id="bend", sessionId="s1_0", referenceId="s0_0",
                direction=direction, distance=16)
    first, second = layout(s, [bend], {})["y"]
    assert min(sign * (u-v) for u in second.values() for v in first.values()) >= 16-1e-5
    with pytest.raises(Conflict) as exc:
        layout(s, [bend, dict(id="fix", type="straighten", actorId="a")], {})
    assert set(exc.value.conflictingEditIds) == {"bend", "fix"}


def test_fog_replay(harbor):
    """Original Fog Harbor checks, scaling 01:42–01:54 and linking 02:08–02:19."""
    s, p, edits = harbor["story"], harbor["settings"], harbor["edits"]
    base = layout(s, [], p)
    scaled = layout(s, edits[:1], p)
    assert scaled["order"] == base["order"]
    for i, (old, new) in enumerate(zip(base["y"], scaled["y"])):
        if i in (2, 3):
            assert new["man"]-new["qiao"] == pytest.approx(3*(old["man"]-old["qiao"]))
        else:
            assert old == new
    for length in [2,3,2]:
        replayed = layout(s, edits[:length], p)
        assert replayed["y"] == scaled["y"]
        assert replayed["metrics"]["crossings"] == base["metrics"]["crossings"]
        assert replayed["metrics"]["maxViolation"] < 1e-4 * p["baseLineWidth"]


@given(st.lists(partition(), min_size=1, max_size=6))
@settings(max_examples=40, deadline=None)
def test_randomized_geometry(groups):
    """Independent design. Generate compact stories and inspect every gap."""
    result = layout(scene(*groups), [], {"baseLineWidth":1})
    assert result["metrics"]["maxViolation"] < 1e-4
    for i, row in enumerate(groups):
        member = {a: j for j, group in enumerate(row) for a in group}
        y = result["y"][i]
        order = result["order"][i]
        assert sorted(member) == sorted(y) == sorted(order)
        for a, b in zip(order, order[1:]):
            if member[a] == member[b]:
                assert y[b]-y[a] == pytest.approx(3, abs=1e-4)
            else:
                assert y[b]-y[a] >= 9-1e-4
        for group in row:
            indices = [order.index(a) for a in group]
            assert max(indices)-min(indices) == len(group)-1


def test_shift_conflicts_with_same_frame_bend(harbor):
    """Independent design. A location lock and a contrary bend are both named."""
    shift = dict(type="shift", actorId="qing", above=["zhou"], id="lock")
    bend = dict(type="bend", sessionId="t03-dock", referenceId="t03-boat",
                direction="up", distance=12, id="move")
    with pytest.raises(Conflict) as issue:
        layout(harbor["story"], [shift, bend], harbor["settings"])
    assert set(issue.value.conflictingEditIds) == {"lock", "move"}
    assert issue.value.intervals == ["t03"]


def test_scale_protects_bundles_and_reports_clamping():
    """Independent design. Safety clipping is reported alongside QP residuals."""
    s = scene(["ab"], ["ab"], ["ab"])
    edit = dict(type="scaleGap", upperActorId="a", lowerActorId="b",
                start=1, end=2, factor=.1, id="narrow")
    result = layout(s, [edit], {"baseLineWidth": 1})
    assert result["metrics"]["constraintSatisfaction"] == 0
    assert result["metrics"]["maxViolation"] <= 1e-4
    assert result["y"][1]["b"] - result["y"][1]["a"] >= 1
    bundle = dict(id="band", type="bundle", sessionId="s1_0")
    with pytest.raises(Conflict) as issue:
        layout(s, [bundle, edit], {})
    assert set(issue.value.conflictingEditIds) == {"narrow", "band"}
