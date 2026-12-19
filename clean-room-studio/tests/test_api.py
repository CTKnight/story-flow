"""Independent contract tests for Storyline-clean-room §§4.1, 5 and 6."""

import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from backend.app import app

ROOT = Path(__file__).resolve().parents[1]


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as client:
        yield client


@pytest.fixture
def project():
    return json.loads((ROOT / "fog-harbor.json").read_text(encoding="utf-8"))


def test_examples_round_trip(client, project):
    assert client.get("/health").json()["status"] == "ok"
    for path in ("/fog-harbor.json", "/examples/fog-harbor.xml"):
        sample = client.get(path)
        assert sample.status_code == 200
        response = client.post("/import", json={"content": sample.text})
        assert response.status_code == 200
        parsed = response.json()
        for field in ("story", "settings", "edits", "version", "title"):
            assert parsed[field] == project[field]
        if path.endswith(".json"):
            assert parsed == project


def test_xml_derived_intervals_preserve_absence(client):
    xml = """
    <storyline title="Tides">
      <actors><actor id="p" name="Alex"/></actors>
      <locations><location id="r" name="Harbor"/></locations>
      <sessions>
        <session id="s1" start="0" end="0.5" actorIds="p" locationId="r"/>
        <session id="s2" start="2" end="4" actorIds="p" locationId="r"/>
      </sessions>
    </storyline>"""
    parsed = client.post("/import", json={"content": xml}).json()
    assert parsed["title"] == "Tides"
    assert [span["name"] for span in parsed["story"]["intervals"]] == [
        "Interval 01", "Interval 02", "Interval 03"]
    assert [(x["start"], x["end"]) for x in parsed["story"]["intervals"]] == [
        (0, 0.5), (0.5, 2), (2, 4)]
    assert parsed["settings"] == {} and parsed["edits"] == []
    assert client.post("/layout", json=parsed).json()["order"] == [["p"], [], ["p"]]


def test_overlap_reports_both_groups_and_revision(client, project):
    project["story"]["sessions"][5]["actorIds"].append("zhou")
    project["revision"] = 42
    response = client.post("/layout", json=project)
    assert response.status_code == 422
    error = response.json()
    assert error["revision"] == 42
    assert error["actorIds"] == ["zhou"] and error["intervals"] == ["t03"]
    assert all(part in error["reason"] for part in ("Zhou", "[2, 3)", "t03-dock", "t03-boat"))


@pytest.mark.parametrize("section,index,key,value,reason", [
    ("actors", 1, "id", "qing", "Duplicate"),
    ("actors", 1, "color", "url(external)", "color"),
    ("locations", 0, "parentId", "port", "cycle"),
    ("locations", 1, "parentId", "unknown", "does not exist"),
    ("sessions", 0, "locationId", "unknown", "unknown location"),
    ("sessions", 0, "actorIds", ["unknown"], "unknown character"),
    ("sessions", 0, "actorIds", ["zhou", "zhou"], "Duplicate"),
    ("sessions", 0, "end", 0, "end time"),
    ("intervals", 0, "end", 2, "Invalid interval"),
    ("sessions", 0, "end", 0.5, "Split the interval"),
])
def test_reject_invalid_story(client, project, section, index, key, value, reason):
    project["story"][section][index][key] = value
    response = client.post("/import", json={"content": json.dumps(project)})
    assert response.status_code == 422
    assert reason in response.json()["reason"]


@pytest.mark.parametrize("content", [
    "", "{", "<storyline>", "[]", "null", '{"story":NaN}', '"\\ud800"',
    '<!DOCTYPE storyline [<!ENTITY text "hello">]><storyline title="&text;"/>',
])
def test_parse_errors(client, content):
    response = client.post("/import", json={"content": content})
    assert response.status_code == 422
    assert response.json()["reason"]


def test_body_limit(client):
    assert client.post("/import", content=b" " * (8 * 1024**2 + 1)).status_code == 413


def test_layout_roundtrip_and_conflict_recovery(client, project):
    response = client.post("/layout", json={**project, "revision": 12})
    assert response.status_code == 200
    result = response.json()
    assert {"order", "alignments", "y", "bounds", "metrics"} <= result.keys()
    assert result["revision"] == 12 and len(result["order"]) == 6
    pair = {"type": "shift", "start": 0, "end": 1, "above": [], "below": ["man"]}
    locks = [{**pair, "id": "a", "actorId": "qing"},
             {**pair, "id": "b", "actorId": "man", "below": ["qing"]}]
    conflict = client.post("/layout", json={**project, "revision": 13, "edits": locks})
    assert conflict.status_code == 409
    assert conflict.json()["revision"] == 13
    assert set(conflict.json()["conflictingEditIds"]) == {"a", "b"}
    assert set(conflict.json()["actorIds"]) == {"qing", "man"}
    assert client.post("/layout", json=project).json()["y"] == result["y"]


@pytest.mark.parametrize("edit", [
    {"type": "bundle", "sessionId": "absent"},
    {"type": "scaleGap", "start": 0, "end": 1, "upperActorId": "man", "lowerActorId": "zhou"},
    {"type": "label", "anchor": {"type": "gap", "time": 1, "upperLocationId": "missing"}},
    {"type": "curve", "actorId": "qing", "start": 0, "end": 1, "points": []},
    {"type": "image", "anchor": {"type": "point", "time": 1, "y": 0}, "text": "external"},
])
def test_invalid_edits_give_actionable_errors(client, project, edit):
    project["edits"] = [{"id": "broken", **edit}]
    response = client.post("/import", json={"content": json.dumps(project)})
    assert response.status_code == 422
    assert response.json()["conflictingEditIds"] == ["broken"]


def test_layout_accepts_manual_gap_between_actors(client, project):
    auto = client.post("/layout", json={**project, "edits": []}).json()
    upper, lower = auto["order"][0][:2]
    scale = {"type": "scaleGap", "id": "scale", "upperActorId": upper, "lowerActorId": lower,
             "start": 0, "end": 1, "factor": 2, "freezeOutside": True}
    changed = client.post("/layout", json={**project, "edits": [scale]}).json()
    assert changed["y"][1:] == auto["y"][1:]
    before, after = auto["y"][0], changed["y"][0]
    assert after[lower] - after[upper] == pytest.approx(2 * (before[lower] - before[upper]))
