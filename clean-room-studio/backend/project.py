"""Version 1 of the local storyline interchange format."""

import json
import math
from collections import defaultdict
from typing import Annotated, Literal
from xml.etree.ElementTree import ParseError

from defusedxml import ElementTree
from defusedxml.common import DefusedXmlException
from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator

PALETTE = ("#096557", "#CE581B", "#3558BA", "#8B509D", "#947321", "#A94053")
ID = Annotated[str, Field(pattern=r"^[\w.-]{1,96}$")]
Name = Annotated[str, Field(min_length=1, max_length=255, pattern=r"\S")]
Time = Annotated[int | float, Field(ge=-1e12, le=1e12)]
Positive = Annotated[int | float, Field(ge=1e-6, le=1000)]
Color = Annotated[str, Field(pattern=r"^#[0-9a-fA-F]{6}$")]


class InputError(ValueError):
    def __init__(self, reason, *, actors=(), intervals=(), edits=()):
        super().__init__(reason)
        self.actorIds = list(actors)
        self.intervals = list(intervals)
        self.conflictingEditIds = list(edits)


class Record(BaseModel):
    model_config = ConfigDict(extra="allow", strict=True, allow_inf_nan=False)


class Item(Record):
    id: ID

    @field_validator("id")
    @classmethod
    def safe_id(cls, value):
        if value in {"__proto__", "prototype", "constructor", "toString", "hasOwnProperty"}:
            raise ValueError("This name is reserved.")
        return value


class Interruption(Record):
    start: Time
    end: Time


class Actor(Item):
    name: Name
    color: Color = PALETTE[0]
    width: Positive = 4
    dashed: bool = False
    shortName: Name | None = None
    endMark: Literal["solid", "open"] | None = None
    interruption: Interruption | None = None
    injuryAt: Time | None = None


class Location(Item):
    name: Name
    parentId: ID | None = None


class Interval(Item):
    start: Time
    end: Time
    name: Name = "Interval"
    chapter: Name | None = None


class Session(Interval):
    locationId: ID
    actorIds: list[ID] = Field(min_length=1, max_length=100)


class Story(Record):
    actors: list[Actor] = Field(min_length=1, max_length=100)
    locations: list[Location] = Field(min_length=1, max_length=256)
    sessions: list[Session] = Field(min_length=1, max_length=10000)
    intervals: list[Interval] = Field(default_factory=list, max_length=1000)


class Settings(Record):
    presentation: Literal["print"] | None = None
    baseLineWidth: Positive = 4
    innerGapFactor: Positive = 3
    outerGapMinFactor: Positive = 9
    beta: Positive = 1
    locationChildOrder: dict[ID, list[ID]] = Field(default_factory=dict)


class Point(Record):
    time: Time
    y: Time


class Anchor(Record):
    type: Literal["gap", "point"]
    time: Time
    y: Time | None = None
    upperLocationId: ID | None = None
    lowerLocationId: ID | None = None
    fraction: float = Field(default=0.5, ge=0, le=1)


class Edit(Item):
    type: ID
    enabled: bool = True
    actorId: ID | None = None
    actorIds: list[ID] = Field(default_factory=list, max_length=100)
    above: list[ID] = Field(default_factory=list, max_length=100)
    below: list[ID] = Field(default_factory=list, max_length=100)
    sessionId: ID | None = None
    referenceId: ID | None = None
    upperLocationId: ID | None = None
    lowerLocationId: ID | None = None
    upperActorId: ID | None = None
    lowerActorId: ID | None = None
    start: Time | None = None
    end: Time | None = None
    distance: Positive = 1
    slots: dict[ID, Time] = Field(default_factory=dict)
    nameTimes: dict[ID, Annotated[list[Time], Field(max_length=100)]] = Field(default_factory=dict, max_length=100)
    direction: Literal["up", "down"] | None = None
    factor: Positive = 1
    freezeOutside: bool = True
    points: list[Point] = Field(default_factory=list)
    anchor: Anchor | None = None
    text: str = ""
    color: Color | None = None
    angle: Time = 0
    size: Positive = 12


class Project(Record):
    version: Literal[1] = 1
    title: Name = "Untitled story"
    story: Story
    settings: Settings = Field(default_factory=Settings)
    edits: list[Edit] = Field(default_factory=list, max_length=1000)


def indexed(items, category):
    by_id = {}
    for item in items:
        if item.id in by_id:
            raise InputError(f"Duplicate {category} ID '{item.id}'.")
        by_id[item.id] = item
    return by_id


def check_locations(locations, order):
    for loc in locations.values():
        seen = set()
        current = loc
        while current.parentId is not None:
            if current.parentId not in locations:
                raise InputError(f"The parent '{current.parentId}' of location '{current.id}' does not exist.")
            if current.id in seen:
                raise InputError(f"The location hierarchy has a cycle at '{current.id}'.")
            seen.add(current.id)
            current = locations[current.parentId]
    if sum(loc.parentId is None for loc in locations.values()) != 1:
        raise InputError("The location tree must have exactly one root.")
    for parent, children in order.items():
        if parent not in locations or len(set(children)) != len(children) or any(
            child not in locations or locations[child].parentId != parent for child in children
        ):
            raise InputError(f"The child order for '{parent}' includes duplicate or invalid locations.")


def check_timeline(story, actors, locations):
    appearances = defaultdict(list)
    boundaries = set()
    for session in story.sessions:
        if session.start >= session.end:
            raise InputError(f"The end time for group '{session.id}' must follow its start time.")
        if session.locationId not in locations:
            raise InputError(f"Group '{session.id}' references unknown location '{session.locationId}'.")
        if len(set(session.actorIds)) != len(session.actorIds):
            raise InputError(f"Duplicate character in group '{session.id}'.")
        boundaries.update((session.start, session.end))
        for actor in session.actorIds:
            if actor not in actors:
                raise InputError(f"Group '{session.id}' references unknown character '{actor}'.", actors=[actor])
            appearances[actor].append(session)

    if not story.intervals:
        times = sorted(boundaries)
        if len(times) > 1001:
            raise InputError("A story can have at most 1,000 intervals.")
        story.intervals = [
            Interval(id=f"t{i:02}", name=f"Interval {i:02}", start=a, end=b)
            for i, (a, b) in enumerate(zip(times, times[1:]), 1)
        ]
    indexed(story.intervals, "interval")
    last = story.intervals[0].start
    for span in story.intervals:
        if span.start != last or span.start >= span.end:
            raise InputError(
                f"Invalid interval '{span.id}'. List nonempty intervals in time order without gaps or overlaps."
            )
        boundaries.discard(span.start)
        last = span.end
    boundaries.discard(last)
    if boundaries:
        raise InputError(
            f"Split the interval at time {min(boundaries)} or omit the intervals field to generate them automatically."
        )

    for member in actors.values():
        if member.injuryAt is not None and not any(
            s.start <= member.injuryAt < s.end for s in appearances.get(member.id, [])
        ):
            raise InputError(f"{member.name} is absent at the specified injury time.")
        if member.interruption:
            if not story.intervals[0].start <= member.interruption.start < member.interruption.end <= last:
                raise InputError(f"The interruption range for {member.name} is invalid.")
    for actor, sessions in appearances.items():
        sessions.sort(key=lambda s: s.start)
        for left, right in zip(sessions, sessions[1:]):
            if right.start < left.end:
                start, end = right.start, min(left.end, right.end)
                spans = [t.id for t in story.intervals if start <= t.start < end]
                raise InputError(
                    f"{actors[actor].name} ({actor}) belongs to both groups "
                    f"{left.id} and {right.id} during [{start}, {end}).",
                    actors=[actor], intervals=spans,
                )


def check_edit(edit, actors, locations, sessions):
    def check(condition, reason):
        if not condition:
            raise InputError(f"Edit '{edit.id}' {reason}.", edits=[edit.id])

    for actor in (edit.actorId, edit.upperActorId, edit.lowerActorId,
                  *edit.actorIds, *edit.above, *edit.below):
        if actor is not None:
            check(actor in actors, f"references unknown character '{actor}'")
    for loc in (edit.upperLocationId, edit.lowerLocationId):
        if loc is not None:
            check(loc in locations, f"references unknown location '{loc}'")
    for session in (edit.sessionId, edit.referenceId):
        if session is not None:
            check(session in sessions, f"references unknown group '{session}'")
    links = {"merge", "connect", "twine"}
    if edit.type in links | {"drag", "scaleGap", "curve"} or (edit.start is not None and edit.end is not None):
        check(edit.start is not None and edit.end is not None and edit.start < edit.end,
              "requires a start time earlier than its end time")
    if edit.type in {"drag", "shift", "straighten", "curve"}:
        check(edit.actorId, "requires a character")
    if edit.type in {"drag", "shift"}:
        check(edit.above or edit.below, "requires a reference character for ordering")
    if edit.type in {"bend", "bundle"}:
        check(edit.sessionId, "requires a group")
    if edit.type == "bend":
        check(edit.referenceId and edit.referenceId != edit.sessionId, "requires a different group as a reference")
        check(edit.direction, "requires a direction of 'up' or 'down'")
    if edit.type == "placement":
        check(edit.slots and set(edit.slots) == set(sessions), "must specify a position for each group")
        check(set(edit.nameTimes).issubset(actors), "uses an unknown character for an inline label")
    if edit.type == "scaleGap":
        check("factor" in edit.model_fields_set, "requires a spacing factor")
        check((edit.upperLocationId and edit.lowerLocationId) or
              (edit.upperActorId and edit.lowerActorId), "requires locations or characters on both sides of the gap")
    if edit.type in links:
        check(len(set(edit.actorIds)) >= 2, "requires at least two distinct characters")
    if edit.type == "curve":
        check(len(edit.points) >= 2 and all(a.time < b.time for a, b in
              zip(edit.points, edit.points[1:])), "requires at least two stroke points in increasing time order")
    if edit.type in {"label", "rect", "ellipse", "image"}:
        anchor = edit.anchor
        check(anchor, "requires an annotation anchor")
        if anchor.type == "gap":
            check(anchor.upperLocationId in locations and anchor.lowerLocationId in locations,
                  "uses an unknown location for the annotation anchor")
        else:
            check(anchor.y is not None, "requires a vertical position for the annotation")
        if edit.type == "image":
            check(edit.text.startswith(("data:image/png;base64,", "data:image/jpeg;base64,",
                  "data:image/webp;base64,", "data:image/gif;base64,")), "requires an embedded PNG, JPEG, WebP or GIF")


def validate_project(data):
    try:
        project = Project.model_validate(data)
    except ValidationError as exc:
        issue = exc.errors(include_input=False, include_url=False)[0]
        path = ".".join(map(str, issue["loc"])) or "Project"
        reason = {
            "missing": "is required", "too_long": "exceeds the length limit", "too_short": "cannot be empty",
            "string_too_short": "cannot be blank", "literal_error": "has an unsupported value",
            "greater_than_equal": "is too small",
        }.get(issue["type"], "has an invalid format or a value outside the allowed range")
        if path == "version":
            raise InputError("Only project version 1 is supported.") from exc
        raise InputError(f"{path} {reason}.") from exc
    story = project.story
    actors = indexed(story.actors, "character")
    locations = indexed(story.locations, "location")
    sessions = indexed(story.sessions, "group")
    indexed(project.edits, "edit")
    check_locations(locations, project.settings.locationChildOrder)
    check_timeline(story, actors, locations)
    for edit in project.edits:
        check_edit(edit, actors, locations, sessions)
    result = project.model_dump(exclude_unset=True)
    result.setdefault("title", project.title)
    result.setdefault("version", 1)
    result.setdefault("settings", {})
    result.setdefault("edits", [])
    for i, actor in enumerate(result["story"]["actors"]):
        actor.setdefault("color", PALETTE[i % len(PALETTE)])
    for loc in result["story"]["locations"]:
        loc.setdefault("parentId", None)
    for span in result["story"]["intervals"]:
        span.setdefault("name", span["id"])
    return result


def _check_json(value, depth=0):
    if depth > 64:
        raise InputError("The file exceeds the nesting depth limit.")
    if isinstance(value, dict):
        for key, item in value.items():
            key.encode("utf-8")
            _check_json(item, depth + 1)
    elif isinstance(value, list):
        for item in value:
            _check_json(item, depth + 1)
    elif isinstance(value, str):
        value.encode("utf-8")
    elif isinstance(value, float) and not math.isfinite(value):
        raise InputError("JSON numbers must be finite.")


def _unique_fields(pairs):
    result = {}
    for name, value in pairs:
        if name in result:
            raise InputError("A JSON object contains duplicate fields.")
        result[name] = value
    return result


def read_json(content):
    try:
        data = json.loads(content, object_pairs_hook=_unique_fields)
        _check_json(data)
        return data
    except json.JSONDecodeError as exc:
        raise InputError(f"Invalid JSON at line {exc.lineno}, column {exc.colno}.") from exc
    except InputError:
        raise
    except (RecursionError, ValueError) as exc:
        raise InputError("Provide a valid UTF-8 JSON file.") from exc


def read_xml(content):
    try:
        root = ElementTree.fromstring(content, forbid_dtd=True)
    except DefusedXmlException as exc:
        raise InputError("Remove DTD and entity declarations from the XML file.") from exc
    except ParseError as exc:
        raise InputError(f"Invalid XML at line {exc.position[0]}.") from exc
    if root.tag != "storyline" or root.get("version", "1") != "1":
        raise InputError("Use a version 1 <storyline> XML file.")
    story = {}
    result = {"version": 1, "title": root.get("title", "Untitled story"), "story": story}
    sections = {"actors": "actor", "locations": "location", "sessions": "session",
                "intervals": "interval"}
    for group in root:
        if group.tag in story or group.tag in result:
            raise InputError(f"Duplicate XML element <{group.tag}>.")
        if group.tag in ("settings", "edits"):
            result[group.tag] = read_json(group.text or "")
            continue
        if group.tag not in sections:
            raise InputError(f"Unknown XML element <{group.tag}>.")
        records = story[group.tag] = []
        for node in group:
            if node.tag != sections[group.tag] or len(node):
                raise InputError(
                    f"<{group.tag}> may contain only <{sections[group.tag]}> elements without child elements."
                )
            item = dict(node.attrib)
            for field in ("start", "end", "width", "dashed"):
                if field in item:
                    item[field] = read_json(item[field])
            if "actorIds" in item:
                item["actorIds"] = item["actorIds"].split()
            records.append(item)
    return result


def import_project(content):
    if not isinstance(content, str) or not (content := content.lstrip("\ufeff \r\n\t")):
        raise InputError("Provide JSON or XML text in the content field.")
    data = read_xml(content) if content.startswith("<") else read_json(content)
    if isinstance(data, dict) and "actors" in data and "story" not in data:
        data = {"story": data, "title": data.get("title", "Untitled story")}
    return validate_project(data)
