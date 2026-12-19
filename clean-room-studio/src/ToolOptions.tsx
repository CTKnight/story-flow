import { useState, useRef, useEffect, type ReactNode } from 'react'
import { Check, ChevronDown, ImagePlus, MousePointer2, Trash2 } from 'lucide-react'
import { active, add, editNames, patch, read, sessionAt, updateEdit, useStudio } from './store'
import type { Edit, EditBody, Layout, Project } from './types'
import './tool-options.css'

const hints = {
  drag: 'Drag a line up or down to reorder characters in the selected intervals.',
  shift: 'Drag a line to change the order everywhere those characters appear together.',
  straighten: 'Click a line to keep it level across consecutive appearances.',
  bundle: 'Click any line in a group to bundle its members. Double-click the band to expand it.',
  bend: 'Drag a group up or down relative to a group in the next or previous interval.',
  scaleGap: 'Drag horizontally between two lines to select a range. Then drag vertically to adjust the gap.',
  link: 'Choose two characters and a relation, then drag horizontally to set the range.',
  curve: 'Draw from left to right. Release to blend the new path into the original line.',
  label: 'Click empty space to add a label or click an annotation to edit it.',
}

type Action = keyof typeof hints
const titles = { ...editNames, label: 'Annotate', link: 'Relations' }
const num = (i: number) => String(i + 1).padStart(2, '0')
const option = (value: string | number, label: string) => (
  <option key={value} value={value}>
    {label}
  </option>
)

function Pick({
  label,
  value,
  onChange,
  children,
}: {
  label: string
  value: string | number
  onChange: (value: string) => void
  children: ReactNode
}) {
  return (
    <label>
      {label}
      <span className="to-select">
        <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
          {children}
        </select>
        <ChevronDown size={14} aria-hidden />
      </span>
    </label>
  )
}

function Apply({ children, disabled }: { children: ReactNode; disabled?: boolean }) {
  const busy = useStudio((s) => s.busy)
  return (
    <button type="submit" className="to-primary" disabled={busy || disabled}>
      <Check size={15} /> {children}
    </button>
  )
}

type TimelineProps = {
  project: Project
  layout: Layout
  tool: Exclude<Action, 'label'>
  index: number
  actor: string
}

function TimelineOptions({ project, layout, tool, index, actor }: TimelineProps) {
  const { actors, intervals, locations, sessions } = project.story
  const { partner, relation, selection } = useStudio()
  useEffect(() => {
    if (tool === 'curve' && !selection) patch({ selection: { actorId: actor, index } })
  }, [tool, actor, index, selection])
  const [last, setLast] = useState(index)
  const [position, setPosition] = useState<number>()
  useEffect(() => {
    setPosition(undefined)
  }, [actor])
  const [factor, setFactor] = useState('2')
  const [refId, setRefId] = useState('')
  const [direction, setDirection] = useState<'up' | 'down'>('up')
  const [distance, setDistance] = useState(24)
  const row = layout.order[index]
  const byId = new Map(actors.map((a) => [a.id, a]))
  const name = (id: string) => byId.get(id)?.name ?? id
  const intervalName = (i: number) => num(i) + ' ' + intervals[i].name
  const session = sessionAt(project, actor, index)
  const range = { start: intervals[index].start, end: intervals[last].end }
  const activeRows = layout.order.slice(index, last + 1)
  const choose = (actorId: string, i: number) =>
    patch({
      selection: { actorId, index: i },
      partner: partner === actorId || !layout.order[i].includes(partner) ? '' : partner,
    })
  const hasRange = tool === 'drag' || tool === 'link' || tool === 'scaleGap'
  const actorsHere =
    tool === 'straighten' || tool === 'curve'
      ? actors.filter((a) => layout.order.some((r) => r.includes(a.id))).map((a) => a.id)
      : row
  const actorInput = (
    <Pick
      label={tool === 'scaleGap' ? 'Upper character' : 'Character'}
      value={actor}
      onChange={(id) => {
        choose(id, row.includes(id) ? index : layout.order.findIndex((r) => r.includes(id)))
      }}
    >
      {actorsHere.map((id) => option(id, name(id)))}
    </Pick>
  )
  const firstInput = tool !== 'straighten' && tool !== 'curve' && (
    <Pick
      label={hasRange ? 'Start interval' : tool === 'shift' ? 'Reference interval' : 'Interval'}
      value={index}
      onChange={(v) => {
        const i = Number(v),
          order = layout.order[i]
        choose(order.includes(actor) ? actor : order[0], i)
      }}
    >
      {intervals.map((t, i) => (
        <option key={t.id} value={i} disabled={!layout.order[i].length}>
          {intervalName(i)}
        </option>
      ))}
    </Pick>
  )
  const intervalsInput = hasRange ? (
    <div className="to-range">
      {firstInput}
      <Pick label="End interval" value={last} onChange={(v) => setLast(Number(v))}>
        {intervals.map((_, i) => i >= index && option(i, intervalName(i)))}
      </Pick>
    </div>
  ) : (
    firstInput
  )
  let fields: ReactNode
  let action: EditBody | undefined
  let text = 'Apply changes'
  let remove: string | undefined
  let issue = ''
  switch (tool) {
    case 'curve':
      fields = <p>Choose a character and draw on the canvas.</p>
      break
    case 'straighten':
      remove = active(project).find((e) => e.type === 'straighten' && e.actorId === actor)?.id
      action = { type: tool, actorId: actor }
      text = remove ? 'Restore bends' : 'Straighten line'
      break
    case 'bundle':
      if (!session) break
      remove = active(project).find((e) => e.type === 'bundle' && e.sessionId === session.id)?.id
      text = remove ? 'Expand bundle' : 'Bundle group'
      if (session.actorIds.length < 2 && !remove) issue = 'Choose a group with at least two characters.'
      fields = <p>Group · {session.actorIds.map(name).join(', ')}</p>
      action = { type: tool, sessionId: session.id }
      break
    case 'shift':
    case 'drag': {
      text = tool === 'shift' ? 'Reorder across story' : 'Move character'
      // Include actors absent from the reference frame when they appear with the target elsewhere.
      const affected = (tool === 'shift' ? layout.order : activeRows).filter((r) => r.includes(actor))
      const others = [...new Set([actor, ...row, ...affected.flat()])].slice(1)
      const slot = Math.min(position ?? row.indexOf(actor), others.length)
      fields = (
        <>
          <Pick label="Position" value={slot} onChange={(v) => setPosition(Number(v))}>
            {others.map((id, i) =>
              option(i, i ? 'Between ' + name(others[i - 1]) + ' and ' + name(id) : 'Above ' + name(id)),
            )}
            {others.length > 0 && option(others.length, 'Below ' + name(others.at(-1)!))}
          </Pick>
          <p>
            Sets the order relative to {others.length} other{' '}
            {others.length === 1 ? 'character' : 'characters'} across {affected.length}{' '}
            {affected.length === 1 ? 'interval' : 'intervals'}.
          </p>
        </>
      )
      if (!others.length) issue = 'No other characters appear in this range.'
      action = {
        type: tool,
        actorId: actor,
        above: others.slice(0, slot),
        below: others.slice(slot),
        ...(tool === 'shift' ? { start: intervals[0].start, end: intervals.at(-1)!.end } : range),
      }
      break
    }
    case 'bend': {
      text = 'Shift group'
      if (!session) break
      const peers = sessions.filter(
        (s) => s.id !== session.id && (s.end === session.start || s.start === session.end),
      )
      const target =
        peers.find((s) => s.id === refId) ?? peers.find((s) => s.actorIds.includes(actor)) ?? peers[0]
      if (!target) issue = 'No reference group appears in an adjacent interval.'
      fields = (
        <>
          <p>Selected group · {session.actorIds.map(name).join(', ')}</p>
          <Pick label="Reference group" value={target?.id ?? ''} onChange={setRefId}>
            {peers.map((s) =>
              option(
                s.id,
                num(intervals.findIndex((t) => t.start === s.start)) +
                  ' ' +
                  locations.find((l) => l.id === s.locationId)?.name +
                  ' · ' +
                  s.actorIds.map(name).join(', '),
              ),
            )}
          </Pick>
          <div className="to-row">
            <Pick
              label="Position"
              value={direction}
              onChange={(v) => setDirection(v === 'up' ? 'up' : 'down')}
            >
              <option value="up">Above</option>
              <option value="down">Below</option>
            </Pick>
            <label>
              Minimum gap
              <input
                required
                type="number"
                min={1}
                max={1000}
                value={distance || ''}
                onChange={(e) => setDistance(Number(e.target.value))}
              />
            </label>
          </div>
        </>
      )
      if (target) action = { type: tool, sessionId: session.id, referenceId: target.id, direction, distance }
      break
    }
    case 'scaleGap': {
      text = 'Apply spacing'
      const lower = row[row.indexOf(actor) + 1]
      if (!lower) issue = 'Choose a character with another line directly below.'
      else if (activeRows.some((r) => r.indexOf(actor) < 0 || r[r.indexOf(actor) + 1] !== lower))
        issue = 'Shorten the range so these lines stay adjacent.'
      fields = (
        <>
          <p>Lower character · {lower ? name(lower) : '—'}</p>
          <label>
            Gap multiplier
            <input
              type="number"
              required
              min={0.1}
              max={1000}
              step="any"
              value={factor}
              onChange={(e) => setFactor(e.target.value)}
            />
          </label>
          <p>Values below 1 narrow the gap. Lines outside the range stay in place.</p>
        </>
      )
      action = {
        type: tool,
        upperActorId: actor,
        lowerActorId: lower,
        factor: Number(factor),
        freezeOutside: true,
        ...range,
      }
      break
    }
    case 'link': {
      const others = row.filter((id) => id !== actor)
      const other = others.includes(partner) ? partner : ''
      if (!others.length || (other && activeRows.some((r) => !r.includes(other) || !r.includes(actor))))
        issue = 'Select a range where both characters appear.'
      fields = (
        <>
          <Pick
            label="Second character"
            value={other}
            onChange={(v) => patch({ partner: v, selection: { actorId: actor, index } })}
          >
            <option value="">Choose a character</option>
            {others.map((id) => option(id, name(id)))}
          </Pick>
          <Pick label="Relation" value={relation} onChange={(v) => patch({ relation: v as typeof relation })}>
            <option value="twine">Twine</option>
            <option value="merge">Merge</option>
            <option value="connect">Connect</option>
          </Pick>
        </>
      )
      if (other) action = { type: relation, actorIds: [actor, other], ...range }
      text = editNames[relation] + ' lines'
      break
    }
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (!issue && !read().busy && action) void (remove ? updateEdit(remove) : add(action))
      }}
    >
      {intervalsInput}
      {actorInput}
      {fields}
      {issue && <p role="status">{issue}</p>}
      {tool !== 'curve' && <Apply disabled={!!issue || !action}>{text}</Apply>}
    </form>
  )
}

type Note = Extract<Edit, { anchor: unknown }>
const isNote = (edit: Edit): edit is Note =>
  'anchor' in edit && ['label', 'rect', 'ellipse', 'image'].includes(edit.type)
function noteHeight(note: Note | undefined, project: Project, layout: Layout) {
  const a = note?.anchor
  if (!a || a.type === 'point') return a?.y ?? 0
  const i = project.story.intervals.findIndex((t) => t.start <= a.time && t.end > a.time)
  const top = layout.bounds[i]?.[a.upperLocationId ?? '']?.bottom
  const bottom = layout.bounds[i]?.[a.lowerLocationId ?? '']?.top
  if (top == null || bottom == null) return a.y ?? 0
  return top + (bottom - top) * (a.fraction ?? 0.5)
}

function NoteOptions({ project, layout, note }: { project: Project; layout: Layout; note?: Note }) {
  const { busy, selection } = useStudio()
  const { intervals } = project.story
  const start = intervals[0].start,
    end = intervals.at(-1)!.end
  const frame = intervals[selection?.index ?? -1]
  const initialY = noteHeight(note, project, layout)
  const [type, setType] = useState<Note['type']>(note?.type ?? 'label')
  const [content, setContent] = useState(note?.type === 'label' ? note.text : 'New label')
  const [data, setData] = useState(
    note?.type === 'image' && /^data:image\/(png|jpeg);base64,/.test(note.text) ? note.text : '',
  )
  const [color, setColor] = useState(note?.color ?? '#334952')
  const [size, setSize] = useState(String(note?.size ?? (!note || note.type === 'label' ? 12 : 50)))
  const [time, setTime] = useState(
    String(note?.anchor.time ?? (frame ? (frame.start + frame.end) / 2 : (start + end) / 2)),
  )
  const [y, setY] = useState(String(initialY))
  const [angle, setAngle] = useState(String(note?.angle ?? 0))
  const [problem, setProblem] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)

  function loadImage(file?: File) {
    if (!file) return
    setData('')
    if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 1024 * 1024) {
      setProblem('Choose a PNG or JPG image up to 1 MB.')
      return
    }
    setProblem('')
    const reader = new FileReader()
    const failed = () => {
      if (fileInput.current?.files?.[0] === file)
        setProblem('This image could not be read. Choose another file.')
    }
    reader.onerror = failed
    reader.onload = () => {
      const img = new Image()
      img.onerror = failed
      img.onload = () => {
        if (fileInput.current?.files?.[0] === file) setData(img.src)
      }
      img.src = String(reader.result)
    }
    reader.readAsDataURL(file)
  }

  async function save() {
    if (busy) return
    const anchor =
      note && note.anchor.time === Number(time) && initialY === Number(y)
        ? note.anchor
        : { type: 'point' as const, time: Number(time), y: Number(y) }
    const text = type === 'image' ? data : type === 'label' ? content.trim() : ''
    const next = { type, text, anchor, size: Number(size), angle: Number(angle), color }
    if (note) await updateEdit(note.id, next)
    else if (await add(next)) patch({ selectedNote: read().project.edits.at(-1)!.id })
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
    >
      <Pick label="Annotation" value={note?.id ?? ''} onChange={(id) => patch({ selectedNote: id })}>
        <option value="">New annotation</option>
        {active(project)
          .filter(isNote)
          .map((item, i) =>
            option(item.id, num(i) + ' ' + (item.type === 'label' ? item.text : editNames[item.type])),
          )}
      </Pick>
      <Pick
        label="Type"
        value={type}
        onChange={(v) => {
          const kind = v as Note['type']
          if ((kind === 'label') !== (type === 'label')) setSize(kind === 'label' ? '12' : '50')
          setType(kind)
        }}
      >
        <option value="label">Text</option>
        <option value="rect">Rectangle</option>
        <option value="ellipse">Ellipse</option>
        <option value="image">Image</option>
      </Pick>
      {type === 'label' && (
        <label>
          Label text
          <input type="text" required value={content} onChange={(e) => setContent(e.target.value)} />
        </label>
      )}
      {type === 'image' ? (
        <>
          <button type="button" className="to-image" onClick={() => fileInput.current?.click()}>
            {data ? <img src={data} alt="Image preview" /> : <ImagePlus size={16} />}
            {data ? 'Replace image' : 'Upload image'}
          </button>
          <input
            ref={fileInput}
            hidden
            aria-label="Image file"
            type="file"
            accept="image/png,image/jpeg"
            onChange={(e) => loadImage(e.target.files?.[0])}
          />
          {problem ? <p role="alert">{problem}</p> : <p>PNG or JPG, up to 1 MB.</p>}
        </>
      ) : (
        <label>
          Color
          <span className="to-color">
            <input type="color" aria-label="Color" value={color} onChange={(e) => setColor(e.target.value)} />
            {color.toUpperCase()}
          </span>
        </label>
      )}
      <div className="to-row">
        <label>
          {type === 'label' ? 'Font size' : 'Width'}
          <input
            type="number"
            min={1}
            step="any"
            required
            value={size}
            onChange={(e) => setSize(e.target.value)}
          />
        </label>
        <label>
          Rotation (°)
          <input type="number" step="any" required value={angle} onChange={(e) => setAngle(e.target.value)} />
        </label>
      </div>
      <div className="to-row">
        <label>
          Time
          <input
            type="number"
            min={start}
            max={end}
            step="any"
            required
            value={time}
            onChange={(e) => setTime(e.target.value)}
          />
        </label>
        <label>
          Y position
          <input type="number" step="any" required value={y} onChange={(e) => setY(e.target.value)} />
        </label>
      </div>
      <div className="to-actions">
        <Apply disabled={type === 'image' ? !data : type === 'label' && !content.trim()}>
          {note ? 'Update annotation' : 'Add annotation'}
        </Apply>
        {note && (
          <button
            type="button"
            disabled={busy}
            aria-label="Delete annotation"
            title="Delete annotation"
            onClick={async () => {
              if (await updateEdit(note.id)) patch({ selectedNote: '' })
            }}
          >
            <Trash2 size={15} />
          </button>
        )}
      </div>
    </form>
  )
}

export default function ToolOptions() {
  const { tool, project, layout, selection, selectedNote } = useStudio()
  if (tool === 'select' || tool === 'pan' || !layout) return null
  const note = active(project)
    .filter(isNote)
    .find((e) => e.id === selectedNote)
  const index =
    selection && layout.order[selection.index]?.length
      ? selection.index
      : layout.order.findIndex((r) => r.length)
  const row = layout.order[index] ?? []
  const actor = selection && row.includes(selection.actorId) ? selection.actorId : row[0]
  return (
    <section className="tool-options" aria-label={titles[tool]}>
      <h3>{titles[tool]}</h3>
      <div className="to-hint">
        <MousePointer2 aria-hidden size={14} />
        <p>{hints[tool]}</p>
      </div>
      {tool === 'label' ? (
        <NoteOptions key={note?.id ?? ''} project={project} layout={layout} note={note} />
      ) : actor ? (
        <TimelineOptions key={[tool, index].join('/')} {...{ tool, project, layout, index, actor }} />
      ) : (
        <p>Assign a character to a scene first.</p>
      )}
    </section>
  )
}
