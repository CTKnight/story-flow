import { useState, useLayoutEffect, useRef, useMemo, useEffect } from 'react'
import { scaleLinear } from 'd3-scale'
import { Minus, Plus, Scan } from 'lucide-react'
import { buildGeometry } from './geometry'
import type { EditBody, Layout, Project } from './types'
import { read, useStudio, patch, add, active, sessionAt, updateEdit, fit, zoomTo } from './store'
import { handleGesture, type Point, type Gap } from './gestures'

const shades = ['#c9ece2', '#dfdef7', '#cbe5fb', '#f5dfc1', '#f4cdd8', '#d1e8c3']
export function tint(p: Project, id: string) {
  const roots = new Set(p.story.locations.map((l) => l.parentId))
  if (roots.has(id)) return '#e3ecec'
  const leaf = p.story.locations.filter((l) => !roots.has(l.id)).findIndex((l) => l.id === id)
  return shades[leaf % shades.length]
}
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
type Gesture = {
  id: string
  points: Point[]
  x: number
  y: number
  off: number
  panY: number
  scroll: boolean
}
type Props = { project: Project; layout: Layout; normal: Layout; base: Layout }
export default function Canvas({ project: p, layout: l, normal, base }: Props) {
  const studio = useStudio(),
    {
      zoom,
      offset,
      panY,
      hidden,
      hovered,
      selection,
      tool,
      compare,
      guides,
      contours,
      labels,
      mutedLocations,
      partner,
    } = studio
  const ref = useRef<SVGSVGElement>(null)
  const [size, resize] = useState([820, 540])
  useLayoutEffect(() => {
    const el = ref.current!,
      obs = new ResizeObserver(([r]) => {
        resize([Math.max(100, r.contentRect.width), Math.max(150, r.contentRect.height)])
      })
    obs.observe(el)
    return () => obs.disconnect()
  }, [])
  const [g, setG] = useState<Gesture | null>(null)
  const [gap, setGap] = useState<Gap | null>(null)
  const [pending, preview] = useState<EditBody | null>(null)
  const [hint, setHint] = useState<{ x: number; y: number; i: number; actorId: string } | null>(null)
  const [swiping, setSwiping] = useState(false)
  const { actors, intervals } = p.story
  const print = p.settings.presentation === 'print'
  const chapters = useMemo(() => {
    const spans = intervals.map((t, i) => ({ ...t, i })).filter((t) => t.chapter)
    return spans.length
      ? spans.map((t, i) => ({ ...t, name: t.chapter!, end: spans[i + 1]?.start ?? intervals.at(-1)!.end }))
      : intervals.map((t, i) => ({ ...t, i }))
  }, [intervals])
  const [w, h] = size
  const [low, high] = useMemo(() => {
    let lo = Infinity,
      hi = -Infinity
    for (const ly of [normal, base])
      for (const row of ly.y)
        for (const n of Object.values(row)) {
          lo = Math.min(n, lo)
          hi = Math.max(n, hi)
        }
    return [Number.isFinite(lo) ? lo : -100, Number.isFinite(hi) ? hi : 100]
  }, [normal, base])
  const ratio = Math.max(
    0.01,
    print
      ? Math.min(1.6, w / 1430, (h - 24) / (high - low + 96))
      : Math.min(1.75, w / 445, (h - 80) / (high - low + 92)),
  )
  const width = w / ratio,
    height = h / ratio
  const margin = print ? 86 : 44 / ratio
  const inner = width - margin * 2
  const tt = scaleLinear()
    .domain([intervals[0].start, intervals.at(-1)!.end])
    .range([0, inner])
    .clamp(true)
  const center = (high + low) / 2
  const top = center - height / 2
  const left = -margin + (zoom >= 1 ? offset * width : (width * (1 - 1 / zoom)) / 2)
  const minY = center - height / (zoom * 2) + panY
  const box = [left, minY, width / zoom, height / zoom]
  const geo = useMemo(() => buildGeometry(p, l, inner), [p, l, inner])
  const names = new Map(actors.map((a) => [a.id, a]))
  const activeId = compare ? '' : hovered || selection?.actorId
  const indexAt = (time: number) => {
    const ix = intervals.findIndex((s) => s.end > time)
    return ix >= 0 ? ix : intervals.length - 1
  }
  const local = (ev: React.PointerEvent<SVGSVGElement>) => {
    const mat = ref.current!.getScreenCTM()!.inverse()
    const pt = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(mat)
    const time = tt.invert(pt.x)
    return { x: pt.x, y: pt.y, time, index: indexAt(time) }
  }
  useEffect(() => {
    setGap(null)
    preview(null)
    setG(null)
    setHint(null)
  }, [tool, p, compare])
  const trackId = (ev: React.PointerEvent<SVGSVGElement>) => (ev.target as SVGElement).dataset.actor || ''
  const start = (ev: React.PointerEvent<SVGSVGElement>) => {
    if (compare || read().busy || ev.button === 2) return
    const note = (ev.target as SVGElement).dataset.note
    if (note && tool !== 'pan') {
      patch({ mode: 'create', tool: 'label', selectedNote: note, selection: null })
      return
    }
    const pt = local(ev),
      scroll = tool === 'pan' || ev.button === 1
    let id = trackId(ev)
    if (tool === 'curve' && !id && selection) id = selection.actorId
    if (!scroll) {
      if (id && tool !== 'label' && tool !== 'scaleGap') {
        if (tool === 'link' && selection && id !== selection.actorId && !partner) patch({ partner: id })
        else if (tool === 'link' && selection && partner) {
          /* Dragging defines the range of the selected pair. */
        } else patch({ selection: { actorId: id, index: pt.index }, selectedNote: '' })
      } else if (tool === 'select') patch({ selection: null, selectedNote: '', partner: '' })
    }
    setHint(null)
    patch({ hovered: '' })
    ev.currentTarget.setPointerCapture(ev.pointerId)
    setG({ id, points: [pt], x: ev.clientX, y: ev.clientY, off: offset, panY, scroll })
  }
  const move = (ev: React.PointerEvent<SVGSVGElement>) => {
    if (compare) return
    const pt = local(ev)
    if (!g) {
      const id = trackId(ev)
      if (id !== hovered) patch({ hovered: id })
      if (id && tool === 'select') {
        const rect = ref.current!.getBoundingClientRect()
        setHint({ x: ev.clientX - rect.left, y: ev.clientY - rect.top, actorId: id, i: pt.index })
      } else setHint(null)
      return
    }
    if (g.scroll) {
      patch({
        offset: clamp(g.off - (ev.clientX - g.x) / (w * zoom), 0, Math.max(0, 1 - 1 / zoom)),
        panY: clamp(g.panY - (ev.clientY - g.y) / (ratio * zoom), -height / 2, height / 2),
      })
    } else setG({ ...g, points: tool === 'curve' ? [...g.points, pt] : [g.points[0], pt] })
  }
  const end = (ev: React.PointerEvent<SVGSVGElement>) => {
    if (!g) return
    if (!g.scroll) handleGesture(g.id, [...g.points, local(ev)], gap, setGap, preview)
    setG(null)
  }
  const first = g?.points[0],
    last = g?.points.at(-1)
  const bundleEdits = active(p).filter((e) => e.type === 'bundle')
  const placement = active(p).findLast((e) => e.type === 'placement')
  const bands = bundleEdits.map((e) => {
    const s = p.story.sessions.find((s) => s.id === e.sessionId)!
    if (!s) return null
    const i = indexAt(s.start),
      ids = s.actorIds.filter((id) => !hidden.includes(id))
    if (!ids.length) return null
    const rgb = [1, 3, 5].map((j) =>
      Math.round(
        ids.reduce((n, id) => n + parseInt(names.get(id)!.color.slice(j, j + 2), 16), 0) / ids.length,
      ),
    )
    const d = intervals
      .slice(i)
      .filter((x) => x.start < s.end)
      .map((t, k) => [
        tt(t.start) + (tt(t.end) - tt(t.start)) * 0.19,
        l.y[k + i][ids[0]],
        tt(t.end) - (tt(t.end) - tt(t.start)) * 0.19,
      ])
      .map(([x, y, x2], j) => (j ? 'L' : 'M') + x + ' ' + y + ' H' + x2)
      .join(' ')
    return (
      <path
        key={s.id}
        data-bundle={s.id}
        data-actor={ids[0]}
        d={d}
        stroke={'rgb(' + rgb.join(',') + ')'}
        strokeWidth={ids.length * (p.settings.baseLineWidth || 4)}
        strokeLinecap="round"
        fill="none"
        className="band"
        onPointerDown={(e) => {
          if (tool !== 'drag') e.stopPropagation()
        }}
        onDoubleClick={() => updateEdit(e.id)}
      >
        <title>Double-click to expand · {ids.length} characters</title>
      </path>
    )
  })
  const session = hint && sessionAt(p, hint.actorId, hint.i)
  const loc = (id?: string) => p.story.locations.find((l) => l.id === id)?.name
  const scrub = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = e.currentTarget,
      rect = el.getBoundingClientRect()
    patch({ offset: clamp((e.clientX - rect.left) / rect.width - 0.5 / zoom, 0, Math.max(0, 1 - 1 / zoom)) })
  }
  const view = (x: number) => (x - left) * ratio * zoom
  const scaleText = 1 / ratio
  return (
    <div className="plot" data-mode={tool}>
      <div className="ruler">
        {chapters.map((span, chapterIndex) => {
          const i = span.i
          const d = tt(span.end) - tt(span.start)
          const need = w < 640 ? 56 : 76
          if (
            chapters.length > 1 &&
            d * ratio * zoom < need &&
            chapterIndex % Math.ceil(need / (d * ratio * zoom))
          )
            return null
          return (
            <button
              key={span.id}
              style={{ left: view(tt(span.start) + d / 2) }}
              className={
                selection &&
                selection.index >= i &&
                selection.index < (chapters[chapterIndex + 1]?.i ?? intervals.length)
                  ? 'picked'
                  : ''
              }
              title={'Go to ' + span.name}
              onClick={() => {
                if (selection) patch({ selection: { ...selection, index: i } })
                else {
                  const z = Math.max(zoom, 2)
                  patch({
                    zoom: z,
                    offset: clamp((tt(span.start) + d / 2 + margin) / width - 0.5 / z, 0, 1 - 1 / z),
                  })
                }
              }}
            >
              <span>{String(chapterIndex + 1).padStart(2, '0')}</span>
              {span.name}
            </button>
          )
        })}
      </div>
      <div className="plot-body">
        <svg
          ref={ref}
          id="drawing"
          role="img"
          aria-label={p.title + ' character timelines'}
          viewBox={box.join(' ')}
          preserveAspectRatio="none"
          data-fullview={[-margin, top, width, height].join(' ')}
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={() => setG(null)}
          onPointerLeave={() => {
            patch({ hovered: '' })
            setHint(null)
          }}
          onWheel={(e) => {
            if (e.ctrlKey || e.metaKey) return
            zoomTo(
              zoom * Math.exp(-e.deltaY * 0.0015),
              (e.clientX - e.currentTarget.getBoundingClientRect().left) / w,
            )
          }}
          fontFamily="system-ui, sans-serif"
        >
          <title>{p.title}</title>
          <rect x={-margin} y={top} width={width} height={height} fill="white" />
          {chapters.map((t, i) => (
            <g key={t.id}>
              {guides && i > 0 && (
                <path
                  d={'M' + tt(t.start) + ' ' + (top - height) + ' v' + height * 3}
                  stroke="#dfe5e8"
                  vectorEffect="non-scaling-stroke"
                  strokeDasharray="3 6"
                />
              )}
              <text
                data-export="true"
                style={{ display: 'none' }}
                x={(tt(t.start) + tt(t.end)) / 2}
                y={top + 22 * (print ? 1 : scaleText)}
                fontSize={print ? 12 : 13 * scaleText}
                textAnchor="middle"
                fill="#4a626b"
              >
                {t.name}
              </text>
            </g>
          ))}
          {contours &&
            geo.contours.map(
              (c) =>
                !mutedLocations.includes(c.locationId) && (
                  <path
                    key={c.locationId}
                    data-location={c.locationId}
                    d={c.d}
                    fill={tint(p, c.locationId)}
                    fillOpacity={c.depth === 1 ? 0.52 : 0.75}
                  />
                ),
            )}
          {print &&
            active(p).map((e) => {
              if (e.type !== 'label' || !e.sessionId) return null
              const group = p.story.sessions.find((s) => s.id === e.sessionId)
              if (!group) return null
              const cx = tt((group.start + group.end) / 2)
              const ys = group.actorIds
                .filter((id) => !hidden.includes(id))
                .map((id) => geo.yAt(id, cx))
                .filter((y): y is number => y !== undefined)
              if (!ys.length) return null
              const top = Math.min(...ys),
                bottom = Math.max(...ys)
              return (
                <ellipse
                  key={e.id}
                  data-highlight={e.sessionId}
                  cx={cx}
                  cy={(top + bottom) / 2}
                  rx={Math.max(25, (tt(group.end) - tt(group.start)) * 0.66)}
                  ry={(bottom - top) / 2 + 14}
                  fill="#647078"
                  fillOpacity=".09"
                  pointerEvents="none"
                />
              )
            })}
          {geo.tracks.map(({ actorId: id, d, x1, x2 }) => {
            if (hidden.includes(id)) return null
            const a = names.get(id)!
            const focus = activeId === id || partner === id
            const start = l.order.findIndex((row) => row.includes(id)),
              stop = l.order.findLastIndex((row) => row.includes(id))
            const y1 = l.y[start][id],
              y2 = l.y[stop][id]
            const sw = a.width ?? p.settings.baseLineWidth ?? 4
            const stroke = focus ? sw + 0.65 : sw
            const paused = a.interruption
            const palette = a.shortName || a.name.slice(0, 7)
            const textSize = print
              ? Math.min(11.5, (p.settings.innerGapFactor || 6) * (p.settings.baseLineWidth || 2) * 0.9)
              : Math.min(13 * scaleText, (p.settings.innerGapFactor || 3) * 3.3)
            const atEnd = stop === intervals.length - 1
            const injuryX = a.injuryAt == null ? undefined : tt(a.injuryAt)
            const injuryY = injuryX === undefined ? undefined : geo.yAt(id, injuryX)
            return (
              <g key={id} data-fade="" opacity={activeId && !focus ? 0.24 : 1} pointerEvents="none">
                <path d={d} stroke="#fff" strokeWidth={stroke + 1.7} strokeLinecap="round" fill="none" />
                <path
                  d={d}
                  data-track={id}
                  stroke={a.color}
                  strokeWidth={stroke}
                  strokeDasharray={a.dashed ? '8 5' : undefined}
                  strokeLinecap="round"
                  fill="none"
                />
                {paused && (
                  <g>
                    <clipPath id={'pause-' + id}>
                      <rect
                        x={tt(paused.start)}
                        width={tt(paused.end) - tt(paused.start)}
                        y={low - 100}
                        height={high - low + 200}
                      />
                    </clipPath>
                    <g clipPath={'url(#pause-' + id + ')'}>
                      <path d={d} stroke="white" strokeWidth={stroke + 1} fill="none" />
                      <path
                        d={d}
                        stroke={a.color}
                        strokeDasharray="1.3 3"
                        strokeLinecap="round"
                        strokeWidth={stroke}
                        fill="none"
                      />
                    </g>
                    {[paused.start, paused.end].map((time) => (
                      <circle
                        key={time}
                        cx={tt(time)}
                        cy={geo.yAt(id, tt(time))}
                        r={5}
                        stroke={a.color}
                        strokeWidth={2}
                        fill="white"
                      />
                    ))}
                  </g>
                )}
                {a.endMark && (
                  <circle
                    data-endmark={a.endMark}
                    cx={x2}
                    cy={y2}
                    r={5}
                    stroke={a.color}
                    strokeWidth={2}
                    fill={a.endMark === 'open' ? 'white' : a.color}
                  />
                )}
                {injuryY !== undefined && (
                  <path
                    data-injury={id}
                    transform={`translate(${injuryX} ${injuryY})`}
                    d="M0 -9 L2 -4 L7 -7 L4 -2 L10 0 L4 2 L7 7 L2 4 L0 9 L-2 4 L-7 7 L-4 2 L-10 0 L-4 -2 L-7 -7 L-2 -4Z"
                    stroke={a.color}
                    strokeWidth={1.2}
                    fill="white"
                  />
                )}
                {labels &&
                  print &&
                  placement?.type === 'placement' &&
                  placement.nameTimes?.[id]?.map((time, idx) => {
                    const x = tt(time),
                      y = geo.yAt(id, x)
                    const pad = (palette.length * 0.33 + 0.4) * textSize
                    if (
                      y === undefined ||
                      [x - pad, x + pad].some((x0) => Math.abs((geo.yAt(id, x0) ?? Infinity) - y) > 1)
                    )
                      return null
                    return (
                      <g key={idx} data-inline={id}>
                        <rect
                          x={x - pad}
                          y={y - textSize * 0.46}
                          width={2 * pad}
                          height={textSize * 0.92}
                          fill="white"
                        />
                        <text
                          x={x}
                          y={y}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fill={a.color}
                          fontSize={textSize * 0.95}
                          fontWeight="600"
                        >
                          {palette}
                        </text>
                      </g>
                    )
                  })}
                {print && atEnd && labels && (
                  <text
                    x={x2 + 6}
                    y={y2}
                    fontWeight="600"
                    fontSize={textSize}
                    dominantBaseline="central"
                    fill={a.color}
                  >
                    {palette}
                  </text>
                )}
                {!print &&
                  [
                    { x: x1, y: y1 },
                    { x: x2, y: y2 },
                  ].map(({ x, y }, k) => (
                    <circle
                      key={k}
                      cx={x}
                      cy={y}
                      r={sw / 2 + 0.85}
                      fill={a.color}
                      stroke="white"
                      strokeWidth=".85"
                    />
                  ))}
                {labels &&
                  (!bundleEdits.some((e) => e.sessionId === sessionAt(p, id, start)?.id) ||
                    l.order[start].find((a) => l.y[start][a] === y1) === id) && (
                    <text
                      x={x1 - 7}
                      y={y1}
                      dominantBaseline="central"
                      textAnchor="end"
                      fontWeight="600"
                      fill={a.color}
                      fontSize={textSize}
                      stroke={print ? 'white' : undefined}
                      strokeWidth={print ? 3 : undefined}
                      paintOrder="stroke"
                    >
                      {palette}
                    </text>
                  )}
              </g>
            )
          })}
          {geo.connections.map(
            ({ d, actorIds }, i) =>
              !actorIds.some((id) => hidden.includes(id)) && (
                <path key={i} d={d} stroke="#58757b" strokeWidth={2.3} strokeLinecap="round" />
              ),
          )}
          {geo.tracks.map(
            (t) =>
              !hidden.includes(t.actorId) && (
                <path
                  key={t.actorId}
                  d={t.d}
                  data-ui=""
                  data-actor={t.actorId}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={10}
                  pointerEvents="stroke"
                />
              ),
          )}
          {bands}
          {active(p).map((e) => {
            if (!('anchor' in e) || !e.anchor) return null
            const { anchor } = e
            const x = tt(anchor.time),
              b = l.bounds[indexAt(anchor.time)]
            const up = b[anchor.upperLocationId || '']?.bottom,
              down = b[anchor.lowerLocationId || '']?.top
            const y =
              anchor.y ??
              (up !== undefined && down !== undefined ? up + (down - up) * (anchor.fraction ?? 0.5) : center)
            const color = e.color || '#334952',
              sz = e.size || (e.type === 'label' ? 12 : 50)
            return (
              <g
                key={e.id}
                transform={'translate(' + x + ' ' + y + ') rotate(' + (e.angle || 0) + ')'}
                className="annotation"
              >
                {e.type === 'label' ? (
                  <text
                    data-note={e.id}
                    textAnchor="middle"
                    fill={color}
                    fontWeight="600"
                    fontSize={sz}
                    stroke={print ? 'white' : undefined}
                    strokeWidth={print ? 4 : undefined}
                    paintOrder="stroke"
                    dominantBaseline="central"
                  >
                    {e.text}
                  </text>
                ) : e.type === 'rect' ? (
                  <rect
                    x={-sz / 2}
                    y={-sz * 0.3}
                    data-note={e.id}
                    width={sz}
                    height={sz * 0.6}
                    rx={3}
                    fill={color}
                    fillOpacity={0.1}
                    stroke={color}
                  />
                ) : e.type === 'ellipse' ? (
                  <ellipse
                    data-note={e.id}
                    rx={sz / 2}
                    ry={sz * 0.3}
                    fill={color}
                    fillOpacity={0.1}
                    stroke={color}
                  />
                ) : e.type === 'image' && /^data:image\/(png|jpeg|webp|gif);base64,/.test(e.text) ? (
                  <image
                    data-note={e.id}
                    href={e.text}
                    x={-sz / 2}
                    y={-sz * 0.3}
                    width={sz}
                    height={sz * 0.6}
                  />
                ) : null}
              </g>
            )
          })}
          <g
            data-ui=""
            pointerEvents="none"
            stroke="#ea7330"
            strokeWidth={1.8}
            fill="none"
            strokeLinecap="round"
          >
            {gap && <path d={'M' + gap.x1 + ' ' + gap.y + ' H' + gap.x2} />}
            {first &&
              last &&
              !g?.scroll &&
              tool !== 'select' &&
              (tool === 'curve' ? (
                <polyline stroke="#2765d2" points={g!.points.map((q) => q.x + ',' + q.y).join(' ')} />
              ) : (
                <path
                  strokeDasharray={tool === 'shift' ? '5 3' : 'none'}
                  d={
                    tool === 'shift'
                      ? 'M0 ' + last.y + ' H' + inner
                      : 'M' +
                        first.x +
                        ' ' +
                        first.y +
                        ' L' +
                        (tool === 'scaleGap' && gap ? first.x : last.x) +
                        ' ' +
                        (tool === 'scaleGap' && !gap ? first.y : last.y)
                  }
                />
              ))}
          </g>
        </svg>
        {hint && session && !g && !compare && (
          <div
            className="hover-tip"
            style={{ left: clamp(hint.x + 15, 6, w - 202), top: Math.max(4, hint.y - 85) }}
          >
            <b>
              {names.get(hint.actorId)?.name} · {intervals[hint.i].name}
            </b>
            <small>
              {loc(session.locationId)}
              {' · '}
              {session.actorIds.map((id) => names.get(id)?.name).join(', ')}
            </small>
          </div>
        )}
        {pending && (
          <div className="floating-prompt">
            {pending.type === 'shift'
              ? 'Reorder across ' +
                l.order.filter((r) => r.includes(pending.actorId)).length +
                ' intervals for ' +
                (pending.above.length + pending.below.length + 1) +
                ' characters'
              : 'Apply reorder'}
            <button onClick={() => preview(null)}>Cancel</button>
            <button
              onClick={() => {
                add(pending)
                preview(null)
              }}
            >
              Apply reorder
            </button>
          </div>
        )}
        {gap && (
          <div className="floating-prompt">
            Draw vertically across the selection to adjust spacing.
            <button onClick={() => setGap(null)}>Cancel</button>
          </div>
        )}
        {compare && <div className="floating-prompt">Showing automatic layout</div>}
      </div>
      <div className="navigator">
        <div
          className="navrail"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            setSwiping(true)
            scrub(e)
          }}
          onPointerMove={(e) => swiping && scrub(e)}
          onPointerUp={() => setSwiping(false)}
          onPointerCancel={() => setSwiping(false)}
          onDoubleClick={() => zoomTo(zoom < 1.5 ? 2 : 1)}
        >
          <svg viewBox={[-margin, low - 20, width, high - low + 40].join(' ')} preserveAspectRatio="none">
            {geo.tracks.map(
              (t) =>
                !hidden.includes(t.actorId) && (
                  <path
                    d={t.d}
                    key={t.actorId}
                    stroke={names.get(t.actorId)?.color}
                    vectorEffect="non-scaling-stroke"
                    strokeWidth="1.5"
                    fill="none"
                  />
                ),
            )}
          </svg>
          <div className="range" style={{ left: offset * 100 + '%', width: Math.min(100, 100 / zoom) + '%' }}>
            <i />
            <i />
          </div>
        </div>
        <div className="zoom">
          <button title="Zoom out" onClick={() => zoomTo(zoom / 1.2)}>
            <Minus />
          </button>
          <button className="percentage" onClick={fit} title="Reset zoom">
            {Math.round(zoom * 100)}%
          </button>
          <button title="Zoom in" onClick={() => zoomTo(zoom * 1.2)}>
            <Plus />
          </button>
          <span />
          <button title="Fit to canvas" onClick={fit}>
            <Scan />
          </button>
        </div>
      </div>
    </div>
  )
}
