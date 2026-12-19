import { describe, expect, it } from 'vitest'
import { buildGeometry } from './geometry'
import type { Edit, Layout, Project } from './types'

// Original fixture, first two frames have equal duration and the third lasts twice as long.
function fixture(edits: Edit[] = []) {
  const project: Project = {
    version: 1,
    title: 'Tide',
    settings: { baseLineWidth: 4 },
    edits,
    story: {
      actors: ['a', 'b', 'c'].map((id) => ({ id, name: id, color: '#ddd' })),
      locations: [
        { id: 'root', name: 'World', parentId: null },
        { id: 'bay', name: 'Bay', parentId: 'root' },
        { id: 'dock', name: 'Dock', parentId: 'bay' },
        { id: 'ship', name: 'Ship', parentId: 'bay' },
      ],
      intervals: [
        [10, 11],
        [11, 12],
        [12, 14],
      ].map(([start, end], i) => ({ start, end, id: 'i' + i, name: 'i' + i })),
      sessions: [
        { id: 'd', actorIds: ['a', 'b'], start: 10, end: 14, locationId: 'dock' },
        { id: 's', actorIds: ['c'], start: 10, end: 11, locationId: 'ship' },
        { id: 'r', actorIds: ['c'], start: 12, end: 14, locationId: 'ship' },
      ],
    },
  }
  const layout: Layout = {
    revision: 1,
    metrics: { crossings: 0, wiggles: 2 },
    order: [
      ['a', 'b', 'c'],
      ['a', 'b'],
      ['a', 'b', 'c'],
    ],
    y: [
      { a: 0, b: 12, c: 48 },
      { a: 10, b: 22 },
      { a: 10, b: 22, c: 58 },
    ],
    bounds: [
      { dock: { top: 0, bottom: 12 }, ship: { top: 48, bottom: 48 }, bay: { top: 0, bottom: 48 } },
      { dock: { top: 10, bottom: 22 }, bay: { top: 10, bottom: 22 } },
      { dock: { top: 10, bottom: 22 }, ship: { top: 58, bottom: 58 }, bay: { top: 10, bottom: 58 } },
    ],
  }
  return { project, layout }
}

function draw(...edits: Edit[]) {
  const { project, layout } = fixture(edits)
  return buildGeometry(project, layout, 400)
}

describe('StoryFlow §5.1 and independent interval geometry', () => {
  it('uses physical durations and the same smoothstep for picking and drawing', () => {
    const g = draw()
    expect(g.tracks[0].d).toBe('M10 0H76C92 0 108 10 124 10H380')
    expect(g.yAt('a', 50)).toBe(0)
    expect(g.yAt('a', 88)).toBeCloseTo(1.5625)
    expect(g.yAt('a', 100)).toBeCloseTo(5)
    expect(g.yAt('a', 300)).toBe(10)
    expect(g.yAt('a', 381)).toBeUndefined()
  })

  it('splits a returning actor and location without assigning an empty contour', () => {
    const g = draw()
    expect(g.tracks[2].d).toBe('M10 48H90M220 58H380')
    expect(g.yAt('c', 150)).toBeUndefined()
    expect(g.contours.map((c) => [c.locationId, c.depth])).toEqual([
      ['bay', 1],
      ['dock', 2],
      ['ship', 2],
    ])
    expect(g.contours[0].d).toMatch(/^M10 -15.6/)
    expect(g.contours[1].d).toMatch(/^M10 -10/)
    expect(g.contours[2].d.match(/Z/g)).toHaveLength(2)
  })

  it('leaves space between siblings even when the gap shrinks', () => {
    const { project, layout } = fixture()
    layout.y[0].c = 20
    layout.bounds[0].bay.bottom = 20
    layout.bounds[0].ship = { top: 20, bottom: 20 }
    const g = buildGeometry(project, layout, 400)
    expect(g.contours[1].d).toContain('15.52')
    expect(g.contours[2].d).toContain('16.48')
  })
})

describe('iStoryline §4.3, Eq. 3 and Twining at 02:08–02:19', () => {
  const link = { id: 'mark', actorIds: ['a', 'b'], start: 12, end: 13 }
  it('fits fixed-time samples, pins both ends and leaves other tracks alone', () => {
    const g = draw({
      id: 'ink',
      type: 'curve',
      actorId: 'a',
      start: 10.9,
      end: 11.5,
      points: [
        { time: 11.25, y: 21 },
        { time: 11.5, y: 99 },
        { time: 10.9, y: 99 },
      ],
    })
    const base = draw()
    expect(g.yAt('a', 125)).toBeCloseTo(20)
    for (const x of [78, 88, 90, 150, 160]) expect(g.yAt('a', x)).toBeCloseTo(base.yAt('a', x)!)
    expect(g.tracks[0].d).not.toBe(base.tracks[0].d)
    expect(g.tracks.slice(1)).toEqual(base.tracks.slice(1))
  })

  it('resamples a two-event freehand stroke and preserves its geometric scale', () => {
    const { project, layout } = fixture([
      {
        type: 'curve',
        id: 'short',
        actorId: 'a',
        start: 12,
        end: 13,
        points: [
          { time: 12, y: 10 },
          { time: 13, y: 32 },
        ],
      },
    ])
    const wide = buildGeometry(project, layout, 800)
    const narrow = buildGeometry(project, layout, 200)
    expect(wide.yAt('a', 500)).toBeCloseTo(20)
    expect(wide.yAt('a', 475)).toBeCloseTo(narrow.yAt('a', 118.75)!)
    expect(wide.yAt('a', 600)).toBe(10)
  })

  it('crosses twice per wave only within the selection without changing solver anchors', () => {
    const { project, layout } = fixture([{ type: 'twine', ...link }])
    const snapshot = structuredClone(layout)
    const g = buildGeometry(project, layout, 400)
    expect([175, 200, 225, 250, 275, 300, 350].map((x) => g.yAt('a', x))).toEqual([
      10, 10, 22, 10, 22, 10, 10,
    ])
    expect(g.yAt('a', 212.5)).toBeCloseTo(g.yAt('b', 212.5)!)
    expect(layout).toEqual(snapshot)
    expect(draw({ type: 'twine', ...link, enabled: false }).tracks).toEqual(draw().tracks)
  })

  it('keeps both actors when merged and clips connectors to common appearances', () => {
    const merged = draw({ type: 'merge', ...link })
    expect(merged.yAt('a', 250)).toBe(16)
    expect(merged.yAt('b', 250)).toBe(16)
    const connected = draw({ ...link, type: 'connect', actorIds: ['a', 'c'], start: 10, end: 14 })
    expect(connected.tracks).toEqual(draw().tracks)
    expect(connected.connections.map((c) => c.d)).toEqual(['M50 0V48', 'M300 10V58'])
  })
})
it('separates steep parallel tracks and anchors an open endpoint on the last segment', () => {
  const { project, layout } = fixture()
  project.settings.presentation = 'print'
  project.story.locations = project.story.locations.slice(0, 1)
  project.story.sessions.forEach((s) => {
    s.locationId = 'root'
  })
  project.story.actors[1].endMark = 'open'
  layout.y[1] = { a: -200, b: -188 }
  const g = buildGeometry(project, layout, 400)
  for (let x = 60; x < 235; x++) expect(g.yAt('b', x)! - g.yAt('a', x)!).toBeGreaterThan(11.99)
  const { x2 } = g.tracks[1]
  expect(g.yAt('b', x2)).toBe(22)
  expect(g.yAt('b', x2 + 0.1)).toBeUndefined()
})
