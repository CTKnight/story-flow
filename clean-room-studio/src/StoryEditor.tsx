import { useEffect, useRef, useState } from 'react'
import { AlertCircle, CalendarDays, CornerDownRight, MapPin, Plus, Trash2, Users, X } from 'lucide-react'
import type { Location, Project, Session, Story } from './types'
import './story-editor.css'

type Props = {
  project: Project
  onClose: () => void
  onSave: (project: Project) => void
}

const tabs = [
  { key: 'actors', label: 'Characters', add: 'Add character', Icon: Users, limit: 100 },
  { key: 'sessions', label: 'Scenes', add: 'Add scene', Icon: CalendarDays, limit: 10000 },
  { key: 'locations', label: 'Locations', add: 'Add location', Icon: MapPin, limit: 256 },
] as const
type Section = (typeof tabs)[number]['key']
const colors = ['#13796B', '#AC5729', '#326ABC', '#8B509D', '#947321', '#C7466D', '#087B96', '#5862B5']

function patchRow<T extends { id: string }>(items: T[], id: string, patch: Partial<T>) {
  return items.map((item) => (item.id === id ? { ...item, ...patch } : item))
}

// Names and colors do not change the relationship trees or the layout.
function structure(story: Story) {
  return JSON.stringify([
    story.actors.map((a) => a.id),
    story.locations.map((l) => [l.id, l.parentId]),
    story.sessions,
  ])
}

function childOrder(order: Record<string, string[]>, locations: Location[]) {
  const result: [string, string[]][] = []
  for (const [id, previous] of Object.entries(order)) {
    const children = locations.filter((l) => l.parentId === id).map((l) => l.id)
    if (children.length) {
      result.push([
        id,
        [
          ...previous.filter((child) => children.includes(child)),
          ...children.filter((child) => !previous.includes(child)),
        ],
      ])
    }
  }
  return Object.fromEntries(result)
}

function ancestry(location: Location, byId: Map<string, Location>) {
  const path = new Set<string>()
  let node: Location | undefined = location
  while (node) {
    if (path.has(node.id)) return null
    path.add(node.id)
    if (node.parentId === null) return path
    node = byId.get(node.parentId)
  }
  return null
}

function sequence(index: number) {
  return String(index + 1).padStart(2, '0')
}

function validate(title: string, story: Story) {
  const { actors, locations, sessions, intervals } = story
  if (!title.trim()) return 'Enter a story title.'
  if (!actors.length) return 'Add at least one character.'
  if (actors.some((a) => !a.name.trim())) return 'Give every character a name.'
  if (locations.some((l) => !l.name.trim())) return 'Give every location a name.'
  const byId = new Map(locations.map((l) => [l.id, l]))
  if (
    locations.filter((l) => l.parentId === null).length !== 1 ||
    locations.some((l) => !ancestry(l, byId))
  ) {
    return 'Check the parent locations. All locations must share one root.'
  }
  if (!sessions.length) return 'Add at least one scene.'
  const people = new Map(actors.map((a) => [a.id, a.name]))
  const occupied = intervals.map(() => new Map<string, number>())
  for (const [i, session] of sessions.entries()) {
    const name = 'Scene ' + sequence(i)
    if (!byId.has(session.locationId)) return name + ' needs a location.'
    if (!session.actorIds.length) return name + ' needs at least one character.'
    if (!(
      session.start < session.end &&
      intervals.some((t) => t.start === session.start) &&
      intervals.some((t) => t.end === session.end)
    ))
      return name + ' has an invalid interval range.'
    for (const [j, time] of intervals.entries()) {
      if (time.start < session.start || time.start >= session.end) continue
      for (const id of session.actorIds) {
        if (!people.has(id)) return name + ' includes an unknown character.'
        const previous = occupied[j].get(id)
        if (previous !== undefined) {
          return `${people.get(id)} appears in scenes ${sequence(previous)} and ${sequence(i)} during “${time.name}”. Keep this character in only one scene.`
        }
        occupied[j].set(id, i)
      }
    }
  }
}

function RemoveButton({ name, reason, remove }: { name: string; reason?: string; remove: () => void }) {
  return (
    <button
      type="button"
      className="se-icon se-delete"
      disabled={!!reason}
      onClick={remove}
      aria-label={'Delete ' + name}
      title={reason || 'Delete ' + name}
    >
      <Trash2 size={15} />
    </button>
  )
}

export default function StoryEditor({ project, onClose, onSave }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [tab, setTab] = useState<Section>('actors')
  const section = tabs.find((t) => t.key === tab)!
  const [title, setTitle] = useState(project.title)
  const [story, setStory] = useState(project.story)
  const { actors, locations, intervals, sessions } = story
  const byId = new Map(locations.map((l) => [l.id, l]))
  const error = validate(title, story)
  const changed = structure(story) !== structure(project.story)

  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])

  function updateSession(id: string, patch: Partial<Session>) {
    setStory({ ...story, sessions: patchRow(sessions, id, patch) })
  }

  function toggle(session: Session, id: string) {
    const actorIds = session.actorIds.includes(id)
      ? session.actorIds.filter((a) => a !== id)
      : [...session.actorIds, id]
    updateSession(session.id, { actorIds })
  }

  function removeActor(id: string) {
    setStory({
      ...story,
      actors: actors.filter((a) => a.id !== id),
      sessions: sessions
        .map((s) => ({ ...s, actorIds: s.actorIds.filter((a) => a !== id) }))
        .filter((s) => s.actorIds.length),
    })
  }

  function addRow() {
    const id = tab + '-' + crypto.getRandomValues(new Uint32Array(3)).join('-')
    if (tab === 'actors') {
      const actor = {
        id,
        name: '',
        color:
          colors.find((c) => !actors.some((a) => a.color.toUpperCase() === c)) ||
          colors[actors.length % colors.length],
      }
      setStory({ ...story, actors: [...actors, actor] })
    } else if (tab === 'locations') {
      const location = { id, name: '', parentId: locations.find((l) => l.parentId === null)!.id }
      setStory({ ...story, locations: [...locations, location] })
    } else {
      const { start, end } = intervals[0]
      const locationId = locations.find((l) => !locations.some((child) => child.parentId === l.id))!.id
      setStory({ ...story, sessions: [...sessions, { id, start, end, locationId, actorIds: [] }] })
    }
    requestAnimationFrame(() => {
      const row = list.current?.lastElementChild
      row?.scrollIntoView({ block: 'nearest' })
      row?.querySelector<HTMLElement>('input[type=text],select')?.focus()
    })
  }

  function save() {
    if (error) return
    const settings = { ...project.settings }
    if (settings.locationChildOrder && changed) {
      settings.locationChildOrder = childOrder(settings.locationChildOrder, locations)
    }
    onSave({
      ...project,
      title: title.trim(),
      settings,
      edits: changed ? [] : project.edits,
      story: {
        ...story,
        actors: actors.map((a) => ({ ...a, name: a.name.trim() })),
        locations: locations.map((l) => ({ ...l, name: l.name.trim() })),
      },
    })
  }

  function timeName(index: number) {
    return sequence(index) + ' ' + intervals[index].name
  }

  function sceneName(s: Session, index: number) {
    const from = intervals.findIndex((t) => t.start === s.start)
    const to = intervals.findIndex((t) => t.end === s.end)
    return (
      'Scene ' +
      sequence(index) +
      ' · ' +
      timeName(from) +
      (from === to ? '' : ' to ' + timeName(to)) +
      ' · ' +
      byId.get(s.locationId)?.name
    )
  }

  return (
    <dialog
      className="story-editor"
      ref={dialog}
      aria-labelledby="se-heading"
      onKeyDown={(e) => e.stopPropagation()}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
    >
      <header className="se-heading">
        <h2 id="se-heading">Edit story data</h2>
        <button type="button" className="se-icon" aria-label="Close" onClick={onClose}>
          <X size={19} />
        </button>
      </header>
      <label className="se-title">
        Story title
        <input
          value={title}
          type="text"
          maxLength={255}
          onChange={(e) => setTitle(e.target.value)}
          required
          placeholder="Enter a story title"
        />
      </label>

      <div className="se-tabs">
        {tabs.map(({ key, Icon, label }) => (
          <button key={key} type="button" aria-pressed={key === tab} onClick={() => setTab(key)}>
            <Icon size={16} />
            {label}
            <span>{story[key].length}</span>
          </button>
        ))}
      </div>

      <div className="se-actions">
        <span>
          {tab === 'actors'
            ? 'Deleting a character removes them from every scene and deletes any scenes left empty.'
            : tab === 'sessions'
              ? 'Select one or more characters. Each character can appear in only one scene per interval.'
              : 'Move all scenes and child locations before deleting a location.'}
        </span>
        <button
          type="button"
          className="se-add"
          onClick={addRow}
          disabled={story[tab].length >= section.limit}
        >
          <Plus size={15} />
          {section.add}
        </button>
      </div>

      <div className="se-list" key={tab} ref={list}>
        {tab === 'actors' && (
          <>
            <div className="se-row se-actors se-labels">
              <span>Color</span>
              <span>Name</span>
              <span>Scenes</span>
              <span>Scene assignment</span>
            </div>
            {actors.map((actor, i) => {
              const appearances = sessions.filter((s) => s.actorIds.includes(actor.id))
              const available = sessions
                .map((s, i) => ({ s, i }))
                .filter(({ s }) => !appearances.some((a) => s.start < a.end && a.start < s.end))
              return (
                <div key={actor.id} className="se-row se-actors">
                  <input
                    type="color"
                    aria-label={'Character ' + sequence(i) + ' color'}
                    value={actor.color}
                    onChange={(e) =>
                      setStory({ ...story, actors: patchRow(actors, actor.id, { color: e.target.value }) })
                    }
                  />
                  <input
                    type="text"
                    maxLength={255}
                    aria-label={'Character ' + sequence(i) + ' name'}
                    required
                    placeholder="Enter name"
                    value={actor.name}
                    onChange={(e) =>
                      setStory({ ...story, actors: patchRow(actors, actor.id, { name: e.target.value }) })
                    }
                  />
                  <span className="se-count">
                    {appearances.length} {appearances.length === 1 ? 'scene' : 'scenes'}
                  </span>
                  <select
                    value=""
                    disabled={!available.length}
                    aria-label={'Add ' + (actor.name || 'new character') + ' to scene'}
                    onChange={(e) =>
                      toggle(
                        sessions.find((s) => s.id === e.target.value)!,
                        actor.id,
                      )
                    }
                  >
                    <option value="" disabled>
                      {available.length ? 'Add to scene' : 'No scenes available'}
                    </option>
                    {available.map(({ s, i }) => (
                      <option key={s.id} value={s.id}>
                        {sceneName(s, i)}
                      </option>
                    ))}
                  </select>
                  <RemoveButton
                    name={'character ' + actor.name}
                    reason={actors.length === 1 ? 'Keep at least one character' : undefined}
                    remove={() => removeActor(actor.id)}
                  />
                </div>
              )
            })}
          </>
        )}

        {tab === 'sessions' && (
          <>
            <div className="se-row se-scenes se-labels">
              <span>No.</span>
              <span>Intervals (inclusive)</span>
              <span>Location</span>
              <span>Characters</span>
            </div>
            {sessions.map((s, i) => {
              const name = 'Scene ' + sequence(i)
              return (
                <div key={s.id} className="se-row se-scenes">
                  <span className="se-count" title={s.id}>
                    {sequence(i)}
                  </span>
                  <div className="se-times">
                    <select
                      value={s.start}
                      aria-label={name + ' start interval'}
                      onChange={(e) => {
                        const time = intervals.find((t) => t.start === Number(e.target.value))!
                        updateSession(s.id, { start: time.start, end: Math.max(time.end, s.end) })
                      }}
                    >
                      {intervals.map((t, j) => (
                        <option key={t.id} value={t.start}>
                          {timeName(j)}
                        </option>
                      ))}
                    </select>
                    <span>to</span>
                    <select
                      value={s.end}
                      aria-label={name + ' end interval'}
                      onChange={(e) => updateSession(s.id, { end: Number(e.target.value) })}
                    >
                      {intervals.map((t, j) => (
                        <option key={t.id} value={t.end} disabled={t.start < s.start}>
                          {timeName(j)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <select
                    value={s.locationId}
                    aria-label={name + ' location'}
                    onChange={(e) => updateSession(s.id, { locationId: e.target.value })}
                  >
                    {locations.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name || 'Unnamed location'}
                      </option>
                    ))}
                  </select>
                  <div className="se-members" role="group" aria-label={name + ' characters'}>
                    {actors.map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        aria-pressed={s.actorIds.includes(a.id)}
                        aria-label={name + ' ' + a.name}
                        onClick={() => toggle(s, a.id)}
                      >
                        <i style={{ backgroundColor: a.color }} />
                        {a.name || 'Unnamed'}
                      </button>
                    ))}
                  </div>
                  <RemoveButton
                    name={name}
                    remove={() =>
                      setStory({ ...story, sessions: sessions.filter((item) => item.id !== s.id) })
                    }
                  />
                </div>
              )
            })}
          </>
        )}

        {tab === 'locations' && (
          <>
            <div className="se-row se-places se-labels">
              <span>Location</span>
              <span>Parent location</span>
              <span>Usage</span>
            </div>
            {locations.map((l, i) => {
              const count = sessions.filter((s) => s.locationId === l.id).length
              const children = locations.filter((child) => child.parentId === l.id).length
              const depth = (ancestry(l, byId)?.size || 1) - 1
              return (
                <div className="se-row se-places" key={l.id}>
                  <div className="se-tree" style={{ paddingLeft: Math.min(depth, 4) * 10 }}>
                    {depth > 0 && <CornerDownRight size={15} />}
                    <input
                      type="text"
                      maxLength={255}
                      aria-label={'Location ' + sequence(i) + ' name'}
                      placeholder="Enter location name"
                      required
                      value={l.name}
                      onChange={(e) =>
                        setStory({ ...story, locations: patchRow(locations, l.id, { name: e.target.value }) })
                      }
                    />
                  </div>
                  {l.parentId === null ? (
                    <span className="se-count">Root location</span>
                  ) : (
                    <select
                      value={l.parentId}
                      aria-label={'Parent of ' + (l.name || 'new location')}
                      onChange={(e) =>
                        setStory({
                          ...story,
                          locations: patchRow(locations, l.id, { parentId: e.target.value }),
                        })
                      }
                    >
                      {locations
                        .filter((parent) => !ancestry(parent, byId)?.has(l.id))
                        .map((parent) => (
                          <option key={parent.id} value={parent.id}>
                            {parent.name || 'Unnamed location'}
                          </option>
                        ))}
                    </select>
                  )}
                  <span className="se-count">
                    {count} {count === 1 ? 'scene' : 'scenes'} · {children}{' '}
                    {children === 1 ? 'child location' : 'child locations'}
                  </span>
                  <RemoveButton
                    name={'location ' + l.name}
                    reason={
                      l.parentId === null
                        ? 'The root location is required'
                        : count || children
                          ? 'Move the scenes and child locations first'
                          : undefined
                    }
                    remove={() =>
                      setStory({ ...story, locations: locations.filter((item) => item.id !== l.id) })
                    }
                  />
                </div>
              )
            })}
          </>
        )}
      </div>

      <footer className="se-footer">
        <div className="se-notice" aria-live="polite">
          {error ? (
            <span className="se-error">
              <AlertCircle size={15} />
              {error}
            </span>
          ) : (
            changed &&
            project.edits.length > 0 && (
              <span>
                <AlertCircle size={15} />
                Saving this structural change removes {project.edits.length}{' '}
                {project.edits.length === 1 ? 'edit' : 'edits'}, including annotations. You can undo this.
              </span>
            )
          )}
        </div>
        <button type="button" className="se-cancel" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="se-save" onClick={save} disabled={!!error}>
          Save changes
        </button>
      </footer>
    </dialog>
  )
}
