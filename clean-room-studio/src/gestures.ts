import type { EditBody, Layout, Project } from './types'
import { active, add, commit, notify, patch, read, sessionAt, uid, updateEdit, when } from './store'
export type Point = { x: number; y: number; time: number; index: number }
export type Gap = {
  start: number
  end: number
  x1: number
  x2: number
  y: number
  upperActorId: string
  lowerActorId: string
}
export function pickGap(p: Project, l: Layout, a: Point, b: Point): Gap | undefined {
  const lo = Math.min(a.index, b.index),
    hi = Math.max(a.index, b.index)
  const k = Math.floor((lo + hi) / 2),
    ref = l.y[k]
  const lower = l.order[k].findIndex((id) => ref[id] > a.y)
  if (lower < 1) return
  const [upperActorId, lowerActorId] = l.order[k].slice(lower - 1, lower + 1)
  return {
    start: when(p, lo).start,
    end: when(p, hi).end,
    x1: Math.min(a.x, b.x),
    x2: Math.max(a.x, b.x),
    y: a.y,
    upperActorId,
    lowerActorId,
  }
}
export function toggleSession(p: Project, actorId: string, index: number, kind: 'straighten' | 'bundle') {
  const session = sessionAt(p, actorId, index)
  if (!session) return
  const match = active(p).find((e) =>
    kind === 'bundle'
      ? e.type === 'bundle' && e.sessionId === session.id
      : e.type === 'straighten' && e.actorId === actorId,
  )
  if (match) return updateEdit(match.id)
  if (kind === 'bundle' && session.actorIds.length < 2) {
    notify('Select a group with at least two characters.')
    return
  }
  return add(kind === 'bundle' ? { type: 'bundle', sessionId: session.id } : { type: 'straighten', actorId })
}
export function dragEdit(
  p: Project,
  l: Layout,
  actorId: string,
  from: Point,
  to: Point,
  shift: boolean,
): EditBody | undefined {
  const i = from.index,
    others = l.order[i].filter((id) => id !== actorId)
  const above = others.filter((id) => l.y[i][id] < to.y),
    below = others.filter((id) => l.y[i][id] >= to.y)
  if (others.length === 0 || above.length === l.order[i].indexOf(actorId)) return
  // Keep the same ordering convention as the global position picker for co-stars absent here.
  if (shift) {
    const related = new Set(l.order.filter((r) => r.includes(actorId)).flat())
    for (const id of related) if (id !== actorId && !others.includes(id)) below.push(id)
  }
  return {
    type: shift ? 'shift' : 'drag',
    actorId,
    above,
    below,
    start: when(p, shift ? 0 : i).start,
    end: when(p, shift ? p.story.intervals.length - 1 : i).end,
  }
}
export function handleGesture(
  actorId: string,
  points: Point[],
  gap: Gap | null,
  setGap: (g: Gap | null) => void,
  preview: (e: EditBody) => void,
) {
  const { tool, project: p, layout: l, selection, partner, relation } = read()
  if (!l) return
  const from = points[0],
    to = points.at(-1)!,
    i = from.index
  const distance = Math.hypot(to.x - from.x, to.y - from.y)
  const moving = distance > 2
  if (tool === 'label') {
    const id = uid()
    commit({
      ...p,
      edits: [
        ...p.edits,
        {
          type: 'label',
          id,
          anchor: { type: 'point', time: from.time, y: from.y },
          text: 'New note',
          size: 12,
        },
      ],
    }).then((ok) => {
      if (ok) patch({ selectedNote: id })
    })
    return
  }
  if (tool === 'scaleGap') {
    if (!moving) return
    if (!gap) {
      const g = pickGap(p, l, from, to)
      if (!g || Math.abs(to.x - from.x) < 3) {
        notify('Draw horizontally between two lines to select a range.')
        return
      }
      setGap(g)
      return
    }
    if (
      Math.max(to.y, from.y) < gap.y ||
      Math.min(to.y, from.y) > gap.y ||
      from.x < gap.x1 - 3 ||
      from.x > gap.x2 + 3
    ) {
      notify('Draw vertically across the orange selection.')
      return
    }
    const { upperActorId, lowerActorId, start, end } = gap
    setGap(null)
    const delta = to.y - from.y
    const k = p.story.intervals.findIndex((t) => t.start === start)
    const orig = l.y[k][lowerActorId] - l.y[k][upperActorId]
    if (!Number.isFinite(orig) || orig <= 0) {
      notify('Select a range where both characters appear.')
      return
    }
    const factor = Math.max(0.3, Math.min(6, 1 + delta / orig))
    add({ type: 'scaleGap', factor, upperActorId, lowerActorId, start, end, freezeOutside: true })
    return
  }
  if (tool === 'link') {
    if (!selection) return
    const second = partner || actorId
    if (!second || second === selection.actorId) {
      notify('Choose a second character, then drag horizontally to set the range.')
      return
    }
    if (!moving) {
      patch({ partner: second })
      notify('Drag horizontally to set the range for this relation.')
      return
    }
    if (Math.abs(to.x - from.x) < 2 || from.time === to.time) {
      notify('Drag along the timeline to select a range.')
      return
    }
    const paired = l.order.slice(Math.min(i, to.index), Math.max(i, to.index) + 1)
    if (paired.some((r) => !r.includes(second) || !r.includes(selection.actorId))) {
      notify('Select a range where both characters appear.')
      return
    }
    add({
      type: relation,
      actorIds: [selection.actorId, second],
      start: Math.min(from.time, to.time),
      end: Math.max(from.time, to.time),
    })
    return
  }
  if (!actorId) return
  if (tool === 'straighten' || tool === 'bundle') {
    toggleSession(p, actorId, i, tool)
    return
  }
  if (!moving) return
  if (tool === 'drag' || tool === 'shift') {
    const e = dragEdit(p, l, actorId, from, to, tool === 'shift')
    if (!e) {
      notify('Drag the character above or below another line.')
      return
    }
    if (tool === 'shift') preview(e)
    else add(e)
  }
  if (tool === 'bend') {
    const s = sessionAt(p, actorId, i)
    const refs = [i - 1, i + 1].map((k) => sessionAt(p, actorId, k))
    const ref = refs.find((x) => x && x.id !== s?.id)
    if (!s || !ref) {
      notify('Choose another reference scene in the properties panel.')
      return
    }
    add({
      type: 'bend',
      sessionId: s.id,
      referenceId: ref.id,
      direction: to.y < from.y ? 'up' : 'down',
      distance: Math.max(4, Math.abs(to.y - from.y)),
    })
  }
  if (tool === 'curve') {
    if (Math.abs(to.x - from.x) < 4) {
      notify('Draw a curve along the timeline.')
      return
    }
    const sorted = points
      .slice()
      .sort((a, b) => a.time - b.time)
      .filter((q, k, all) => !k || q.time > all[k - 1].time)
    if (sorted.length < 2) return
    const outside = sorted.some((q) => {
      const group = sessionAt(p, actorId, q.index)
      const bounds = group && l.bounds[q.index][group.locationId]
      const pad = (p.settings.baseLineWidth ?? 4) * 2.5
      return !bounds || q.y < bounds.top - pad || q.y > bounds.bottom + pad
    })
    add({
      type: 'curve',
      actorId,
      start: sorted[0].time,
      end: sorted.at(-1)!.time,
      points: sorted.map(({ time, y }) => ({ time, y })),
    }).then((ok) => {
      if (ok && outside)
        notify('The curve extends beyond the location. The character still belongs to that location.')
    })
  }
}
