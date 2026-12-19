# Storyline Studio project format v1

Storyline Studio accepts JSON and XML. Both formats describe characters, the location tree and the timeline. XML elements and attributes follow this editor’s own schema. Save a complete, editable project as JSON.

[Fog Harbor JSON](../fog-harbor.json) · [Equivalent XML](../examples/fog-harbor.xml)

## Minimal XML example

```xml
<?xml version="1.0" encoding="UTF-8"?>
<storyline version="1" title="Morning Crossing">
  <actors>
    <actor id="a" name="Cloud" color="#096557"/>
    <actor id="b" name="Wind"/>
  </actors>
  <locations>
    <location id="harbor" name="Harbor"/>
    <location id="pier" name="Pier" parentId="harbor"/>
  </locations>
  <sessions>
    <session id="s1" start="0" end="1" locationId="pier" actorIds="a b"/>
    <session id="s2" start="1" end="2" locationId="pier" actorIds="a"/>
  </sessions>
</storyline>
```

## Fields and validation

- A JSON project has the top-level fields `version`, `title`, `story`, `settings` and `edits`. In XML, place the tables from `story` directly under `<storyline>`. Each row uses a singular tag with its fields as attributes.
- Each `id` must be unique within its table. IDs can contain up to 96 characters, including Unicode letters, digits, underscores, hyphens and periods. Characters and locations require a `name`. Colors use six hexadecimal digits prefixed by `#`. The importer assigns missing colors.
- Define exactly one root location. Set its `parentId` to `null` in JSON or omit the attribute in XML. Other locations must reference an existing parent. Cycles are invalid.
- Each session represents an interaction group with at least one member. Supply `actorIds` as a JSON array of IDs or a whitespace-separated list in XML. A character may belong to at most one group at a time. Use `locationId` to identify the group’s location.
- Times may be fractional. Each range includes its start and excludes its end, written `[start, end)`. If you omit `intervals`, the importer splits the timeline at all session boundaries and retains any gaps between sessions. For explicit intervals, use a structure such as `<intervals><interval id="t01" name="Waiting" start="0" end="1"/></intervals>`. Intervals must be contiguous and ordered. Every session must start and end on an interval boundary.
- The optional `settings` and `edits` fields default to an empty object and an empty array, respectively. In XML, put their JSON text inside elements of the same names. Escape characters such as `&` and `<` or use CDATA. The parser rejects DTDs, entity declarations and external references.
- A request can contain up to 8 MiB. The limits are 100 characters, 256 locations, 1,000 intervals, 10,000 groups and 1,000 edits. Complex edits can increase solve time.

## Local API

Send request bodies as UTF-8 JSON objects.

| Endpoint | Request body | Response |
| --- | --- | --- |
| `GET /health` | None | `{"status":"ok"}` |
| `POST /import` | `{"content":"Complete JSON or XML text"}` | Validated project with defaults filled in |
| `POST /layout` | `{story, edits, settings, revision}` | `{order, alignments, y, bounds, metrics, revision}` |

The caller supplies a nonnegative integer `revision` and should discard stale responses. The service returns HTTP 422 for invalid input, 413 for requests exceeding the size limit and 409 for conflicting layout constraints. The response explains the error in `reason`. Where available, `conflictingEditIds`, `actorIds` and `intervals` identify the affected edits, characters and intervals.

## Chapters and scene placement

The [Jurassic Park example](jurassic-park.md) illustrates several optional JSON fields.

- `settings.presentation` set to `print` leaves room for track names, turns and event markers. An interval’s `chapter` label starts a chapter that lasts until the next labeled interval or the end of the story.
- A character’s `shortName` gives its name on the canvas. An `endMark` of `solid` or `open` draws a filled or hollow endpoint. The `injuryAt` time positions a star. The `start` and `end` of an `interruption` delimit a dashed segment with hollow circles at both ends.
- A `placement` edit maps each session ID to a number in `slots`. This number gives the preferred row for the first track of the group relative to the origin. Negative values move upward. One row equals the base line width times the spacing factor within a group. The initial order follows `actorIds`. The solver fits target heights with a quadratic penalty while respecting manual ordering, spacing within groups and hierarchy constraints. If several placement edits exist, the last enabled one applies. The optional `nameTimes` map associates character IDs with times at which to show inline names when the track is sufficiently flat.
- A `label` uses an `anchor` for its text position. An optional `sessionId` highlights the corresponding group with a pale ellipse. Disabling the label also hides its ellipse.
