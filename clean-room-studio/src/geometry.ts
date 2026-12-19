import type { Project, Layout } from './types'

type Knot = { x: number; y: number; slope: number }
type Run = Knot[]
type Paths = Map<string, Run[]>
type Frame = { left: number; right: number; before: number; after: number }
type Bounds = { top: number; bottom: number }
const point = (x: number, y: number, slope = 0): Knot => ({ x, y, slope })
const num = (n: number) => Math.round(n * 10000) / 10000
const xy = (p: Knot) => num(p.x) + ' ' + num(p.y)

// Cubic Hermite segments with a linear time coordinate. Subdividing at any
// position and preserving its tangent leaves the rest of the SVG unchanged.
function sample(run: Run, x: number): Knot {
  let lo = 0,
    hi = run.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (run[mid].x <= x) lo = mid
    else hi = mid
  }
  const a = run[lo],
    b = run[hi]
  if (x === a.x) return a
  if (x === b.x) return b
  const h = b.x - a.x,
    u = (x - a.x) / h
  const c = 3 * (b.y - a.y) - h * (2 * a.slope + b.slope)
  const d = 2 * (a.y - b.y) + h * (a.slope + b.slope)
  return point(x, a.y + u * (h * a.slope + u * (c + u * d)), a.slope + (u * (2 * c + 3 * u * d)) / h)
}

function path(run: Run, start = 'M') {
  let result = start + xy(run[0])
  for (let i = 1; i < run.length; i++) {
    const a = run[i - 1],
      b = run[i]
    const h = (b.x - a.x) / 3
    if (a.y === b.y && !a.slope && !b.slope) result += 'H' + num(b.x)
    else
      result +=
        'C' +
        xy(point(a.x + h, a.y + h * a.slope)) +
        ' ' +
        xy(point(b.x - h, b.y - h * b.slope)) +
        ' ' +
        xy(b)
  }
  return result
}

// Split both tracks and location outlines wherever the subject disappears.
function runsOf<T>(values: (T | undefined)[], visit: (first: number, last: number) => void) {
  for (let i = 0; i < values.length; i++) {
    if (values[i] == null) continue
    const first = i
    while (values[i + 1] != null) i++
    visit(first, i)
  }
}

function plateaus(
  frames: Frame[],
  first: number,
  last: number,
  left: number,
  right: number,
  y: (i: number) => number,
  offsets?: number[],
) {
  const knots = [point(left, y(first))]
  for (let i = first; i < last; i++) {
    if (y(i) === y(i + 1)) continue
    const dx = offsets?.[i] || 0
    knots.push(
      point(Math.max(left, frames[i].after + dx), y(i)),
      point(Math.min(right, frames[i + 1].before + dx), y(i + 1)),
    )
  }
  knots.push(point(right, y(last)))
  return knots
}

function outlines(project: Project, layout: Layout, frames: Frame[]) {
  const w = project.settings.baseLineWidth ?? 4
  const parents = new Map(project.story.locations.map((l) => [l.id, l.parentId]))
  const branches = new Set(parents.values())
  const locations = project.story.locations
    .filter((l) => l.parentId !== null)
    .map((l) => {
      let depth = 0
      for (let p = l.parentId; p != null; p = parents.get(p) ?? null) depth++
      return { ...l, depth }
    })
    .sort((a, b) => a.depth - b.depth)

  // Pad parents first, reserving room for their nested outlines. No outline
  // can take more than 44% of the distance to the nearest external track.
  const padded = frames.map((_, i) => {
    const bounds = new Map<string, Bounds>()
    const ys = Object.values(layout.y[i])
    for (const { id, parentId } of locations) {
      const raw = layout.bounds[i][id]
      if (!raw || !Number.isFinite(raw.top)) continue
      const parent = bounds.get(parentId!)
      const padding = (branches.has(id) ? 3.9 : 2.5) * w
      let top = padding,
        bottom = padding
      if (parent) {
        top = Math.min(top, (raw.top - parent.top) * 0.68)
        bottom = Math.min(bottom, (parent.bottom - raw.bottom) * 0.68)
      }
      for (const y of ys) {
        if (y < raw.top) top = Math.min(top, (raw.top - y) * 0.44)
        if (y > raw.bottom) bottom = Math.min(bottom, (y - raw.bottom) * 0.44)
      }
      bounds.set(id, { top: raw.top - top, bottom: raw.bottom + bottom })
    }
    return bounds
  })

  return locations.flatMap(({ id, depth }) => {
    const bounds = padded.map((frame) => frame.get(id))
    let d = ''
    runsOf(bounds, (first, last) => {
      // All continuing boundaries use the same transition parameter as the
      // tracks. Close a disappearing branch on its own side of the transition.
      const a = frames[first],
        b = frames[last]
      const startCap = Math.min(4 * w, 0.1 * (a.right - a.left))
      const endCap = Math.min(4 * w, 0.1 * (b.right - b.left))
      const left = a.before + startCap,
        right = b.after - endCap
      const top = plateaus(frames, first, last, left, right, (i) => bounds[i]!.top)
      const bottom = plateaus(frames, first, last, left, right, (i) => bounds[i]!.bottom).reverse()
      const cap = (p: Knot, q: Knot, inset: number) => {
        const x = num(p.x + inset * Math.pow(0.65, depth - 1))
        const raw = layout.bounds[inset > 0 ? last : first][id]
        const y1 = num(inset > 0 ? raw.top : raw.bottom)
        const y2 = num(inset > 0 ? raw.bottom : raw.top)
        return `Q${x} ${num(p.y)} ${x} ${y1}V${y2}Q${x} ${num(q.y)} ${xy(q)}`
      }
      d +=
        path(top) +
        cap(top[top.length - 1], bottom[0], endCap) +
        path(bottom, 'L') +
        cap(bottom[bottom.length - 1], top[0], -startCap) +
        'Z'
    })
    return d ? [{ locationId: id, depth, d }] : []
  })
}

// Eq. 3 of iStoryline at fixed times, followed by a shape-preserving
// cubic spline. Harmonic-mean tangents vanish at local extrema.
function freehand(run: Run, left: number, right: number, pen: Map<number, number>) {
  const knots = [sample(run, left)]
  for (const [x, y] of pen) {
    if (left < x && x < right) knots.push(point(x, (y + 0.1 * sample(run, x).y) / 1.1))
  }
  // A quick gesture sometimes has only down/up events. Sample the implied
  // straight pen stroke once between the two pinned endpoints in this case.
  if (knots.length === 1) {
    const x = (left + right) / 2
    const samples = [...pen]
    const after = samples.findIndex((p) => p[0] >= x)
    if (after < 1) return
    const [x0, y0] = samples[after - 1],
      [x1, y1] = samples[after]
    const y = y0 + ((y1 - y0) * (x - x0)) / (x1 - x0)
    knots.push(point(x, (y + 0.1 * sample(run, x).y) / 1.1))
  }
  knots.push(sample(run, right))
  for (let i = 1; i < knots.length - 1; i++) {
    const a = knots[i - 1],
      b = knots[i],
      c = knots[i + 1]
    const u = (b.y - a.y) / (b.x - a.x),
      v = (c.y - b.y) / (c.x - b.x)
    if (u * v > 0) b.slope = (2 * u * v) / (u + v)
  }
  return knots
}

function linked(runs: Run[], left: number, right: number, twine: boolean) {
  const xs = new Set([left, right])
  for (let step = 1; step < 8; step++) xs.add(left + ((right - left) * step) / 8)
  for (const run of runs) for (const p of run) if (left < p.x && p.x < right) xs.add(p.x)
  const result = runs.map((): Run => [])
  for (const x of [...xs].sort((a, b) => a - b)) {
    const original = runs.map((run) => sample(run, x))
    if (x === left || x === right) {
      original.forEach((p, i) => result[i].push(p))
      continue
    }
    const t = (x - left) / (right - left)
    // Two full swaps and returns, or one shared middle section for a merge.
    const phase = twine ? t * 4 : Math.min(1, t * 4, (1 - t) * 4)
    const blend = (1 - Math.cos(Math.PI * phase)) / 2
    const rate = ((2 * Math.PI * Math.sin(Math.PI * phase)) / (right - left)) * (!twine && t > 0.5 ? -1 : 1)
    const mean = point(
      x,
      original.reduce((s, p) => s + p.y, 0) / runs.length,
      original.reduce((s, p) => s + p.slope, 0) / runs.length,
    )
    original.forEach((p, i) => {
      const target = twine ? original[runs.length - 1 - i] : mean
      result[i].push(
        point(
          x,
          p.y + (target.y - p.y) * blend,
          p.slope + (target.slope - p.slope) * blend + rate * (target.y - p.y),
        ),
      )
    })
  }
  return result
}

// Only draw edits where all participants are present. Re-read the original
// runs together before applying any of the replacement curves.
function applyEdits(project: Project, paths: Paths, xOf: (time: number) => number) {
  const connections: { actorIds: string[]; d: string }[] = []
  const edits = project.edits.filter((e) => e.enabled !== false)
  // Attach connector ends to the final paths even if edited afterwards.
  const ordered = [...edits.filter((e) => e.type !== 'connect'), ...edits.filter((e) => e.type === 'connect')]
  for (const e of ordered) {
    if (e.type !== 'curve' && e.type !== 'twine' && e.type !== 'merge' && e.type !== 'connect') continue
    const ids = e.type === 'curve' ? [e.actorId] : [...new Set(e.actorIds)]
    if (e.type !== 'curve' && ids.length < 2) continue
    const pen = new Map<number, number>()
    if (e.type === 'curve') {
      if (!Array.isArray(e.points)) continue
      const points = e.points.filter((p) => Number.isFinite(p?.time) && Number.isFinite(p?.y))
      for (const p of points.sort((a, b) => a.time - b.time)) pen.set(xOf(p.time), p.y)
    }
    function visit(index: number, runs: Run[], left: number, right: number) {
      if (index < ids.length) {
        for (const run of paths.get(ids[index]) ?? []) {
          const lo = Math.max(left, run[0].x),
            hi = Math.min(right, run[run.length - 1].x)
          if (lo < hi) visit(index + 1, [...runs, run], lo, hi)
        }
        return
      }
      if (e.type === 'connect') {
        const x = (left + right) / 2
        const ys = runs.map((run) => sample(run, x).y)
        connections.push({
          actorIds: ids,
          d: 'M' + num(x) + ' ' + num(Math.min(...ys)) + 'V' + num(Math.max(...ys)),
        })
        return
      }
      const edited =
        e.type === 'curve'
          ? [freehand(runs[0], left, right, pen)]
          : linked(runs, left, right, e.type === 'twine')
      runs.forEach((run, i) => {
        const replacement = edited[i]
        if (!replacement) return
        const first = run.findIndex((p) => p.x >= left)
        const last = run.findIndex((p) => p.x > right)
        run.splice(first, (last < 0 ? run.length : last) - first, ...replacement)
      })
    }
    visit(0, [], xOf(e.start), xOf(e.end))
  }
  return connections
}

export function buildGeometry(project: Project, layout: Layout, width: number) {
  const { intervals, actors } = project.story
  const start = intervals[0]?.start ?? 0,
    end = intervals[intervals.length - 1]?.end ?? 1
  const xOf = (time: number) => ((time - start) / (end - start)) * width
  const sizes = intervals.map((t) => xOf(t.end) - xOf(t.start))
  const spread = project.settings.presentation === 'print' && project.story.locations.length === 1
  const bend = spread ? 0.315 : 0.24
  const frames = intervals.map((t, i) => {
    const left = xOf(t.start),
      right = xOf(t.end)
    return {
      left,
      right,
      before: left + bend * Math.min(sizes[i], sizes[i - 1] ?? 0),
      after: right - bend * Math.min(sizes[i], sizes[i + 1] ?? 0),
    }
  })
  // Stagger simultaneous climbs and descents so steep trajectories remain
  // distinguishable. The whole transition stays inside its two half-frames.
  const offsets = new Map(actors.map((a) => [a.id, [] as number[]]))
  if (spread)
    for (let i = 0; i < sizes.length - 1; i++) {
      const span = Math.min(sizes[i], sizes[i + 1])
      for (const dir of [1, -1]) {
        const movers = layout.order[i].filter((id) => (layout.y[i + 1][id] - layout.y[i][id]) * dir > 0.1)
        if (movers.length < 2) continue
        const step = Math.min(7, (0.34 * span) / (movers.length - 1))
        movers.forEach((id, j) => {
          offsets.get(id)![i] = dir * ((movers.length - 1) / 2 - j) * step
        })
      }
    }
  const paths: Paths = new Map()
  for (const { id, endMark } of actors) {
    const ys = layout.y.map((row) => (Number.isFinite(row[id]) ? row[id] : undefined))
    const final = ys.findLastIndex((y) => y !== undefined)
    const runs: Run[] = []
    runsOf(ys, (first, last) => {
      runs.push(
        plateaus(
          frames,
          first,
          last,
          frames[first].left + sizes[first] * 0.1,
          frames[last].right -
            sizes[last] * (endMark && last === final ? (endMark === 'open' ? 0.39 : 0.24) : 0.1),
          (i) => ys[i]!,
          offsets.get(id),
        ),
      )
    })
    if (runs.length) paths.set(id, runs)
  }
  const connections = applyEdits(project, paths, xOf)
  const yAt = (actorId: string, x: number) => {
    const run = paths.get(actorId)?.find((r) => r[0].x <= x && x <= r[r.length - 1].x)
    return run && sample(run, x).y
  }
  const tracks = [...paths].map(([actorId, runs]) => ({
    actorId,
    d: runs.map((run) => path(run)).join(''),
    x1: runs[0][0].x,
    x2: runs.at(-1)!.at(-1)!.x,
  }))
  return { tracks, contours: outlines(project, layout, frames), connections, yAt }
}
