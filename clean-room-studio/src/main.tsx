import { useState, useEffect, useRef, useMemo, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Check,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  Plus,
  X,
  Eye,
  EyeOff,
  SlidersHorizontal,
  Undo2,
  Redo2,
  FileUp,
  FilePenLine,
  Download,
  MapPin,
  ArrowUpDown,
  MousePointer2,
  Hand,
  AlignCenterVertical,
  Combine,
  UnfoldVertical,
  Spline,
  Link2,
  Type,
  Users,
  FolderOpen,
  PanelLeft,
  PanelRight,
  FlipHorizontal2,
  Trash2,
  RotateCcw,
  CircleHelp,
  Compass,
  PenTool,
  TriangleAlert,
  Info,
  History,
  Layers2,
  FileJson2,
  ImageDown,
  GalleryVerticalEnd,
  LoaderCircle,
  type LucideIcon,
} from 'lucide-react'
import {
  useStudio,
  read,
  view,
  patch,
  choose,
  travel,
  loadFile,
  saveSvg,
  commit,
  notify,
  download,
  demo,
  parkRoute,
  autoRoute,
  startingProject,
  restore,
  editNames,
  updateEdit,
  sessionAt,
} from './store'
import type { Actor, Edit, Project, Tool } from './types'
import Canvas, { tint } from './Canvas'
import StoryEditor from './StoryEditor'
import ToolOptions from './ToolOptions'
import XkcdComparison from './XkcdComparison'
import './style.css'
type Action = [Tool, string, LucideIcon]
const explore: Action[] = [
  ['drag', 'Drag', ArrowUpDown],
  ['straighten', 'Straighten', AlignCenterVertical],
  ['bundle', 'Bundle', Combine],
]
const create: Action[] = [
  ['shift', 'Reorder', ArrowUpDown],
  ['bend', 'Shift', Spline],
  ['scaleGap', 'Space', UnfoldVertical],
  ['curve', 'Redraw', PenTool],
  ['link', 'Relations', Link2],
  ['label', 'Annotate', Type],
]
const common: Action[] = [
  ['select', 'Select', MousePointer2],
  ['pan', 'Pan', Hand],
]
const toggle = (list: string[], id: string) =>
  list.includes(id) ? list.filter((x) => x !== id) : [...list, id]
function Head({ edit, help, reference }: { edit: () => void; help: () => void; reference: () => void }) {
  const [menu, setMenu] = useState('')
  const { mode, project: p, compare, past, future, busy, saved } = useStudio()
  const file = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const close = (e: PointerEvent) => {
      if (!(e.target as HTMLElement).closest('.pop-holder')) setMenu('')
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenu('')
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', key)
    }
  }, [])
  const action = (icon: ReactNode, label: string, f: () => void) => (
    <button
      onClick={() => {
        setMenu('')
        f()
      }}
    >
      {icon}
      {label}
    </button>
  )
  return (
    <header className="app-head">
      <div className="header-left">
        <img className="logo" src="/wave.svg" alt="Storyline Studio" />
        <div className="pop-holder">
          <button
            className="project-title"
            title="Project menu"
            onClick={() => setMenu(menu === 'file' ? '' : 'file')}
          >
            <strong>{p.title}</strong>
            <ChevronDown />
          </button>
          {menu === 'file' && (
            <div className="dropdown">
              {action(<FileUp />, 'Import JSON or XML', () => file.current?.click())}
              {action(<FilePenLine />, 'Edit story data', edit)}
              {action(<FileJson2 />, 'Download project JSON', () =>
                download(JSON.stringify(p, null, 2), p.title + '.json', 'application/json'),
              )}
              <hr />
              {parkRoute && action(<GalleryVerticalEnd />, 'Compare with xkcd', reference)}
              {parkRoute ? (
                <>
                  {action(<FolderOpen />, 'Back to workspace', () => location.assign(location.pathname))}
                  {action(
                    <FolderOpen />,
                    autoRoute ? 'Jurassic Park · Authored' : 'Jurassic Park · Automatic',
                    () => location.assign('?example=jurassic-park' + (autoRoute ? '' : '&view=auto')),
                  )}
                  {action(<RotateCcw />, 'Reload example', () => {
                    commit(startingProject, true)
                  })}
                </>
              ) : (
                <>
                  {action(<FolderOpen />, 'Open Fog Harbor', () => {
                    commit(demo, true)
                  })}
                  {action(<FolderOpen />, 'Open Jurassic Park', () =>
                    location.assign('?example=jurassic-park'),
                  )}
                </>
              )}
              {action(<CircleHelp />, 'Help', help)}
            </div>
          )}
        </div>
        <span className="autosave">
          {busy ? <LoaderCircle className="spin" /> : saved ? <CheckCheck /> : null}
          {busy ? 'Computing…' : saved ? 'Saved' : ''}
        </span>
        <input
          aria-label="Import story"
          type="file"
          ref={file}
          hidden
          accept=".json,.xml"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) loadFile(f)
            e.target.value = ''
          }}
        />
      </div>
      <div className="modes">
        <button aria-pressed={mode === 'explore'} onClick={() => view('explore')}>
          <Compass />
          Explore
        </button>
        <button aria-pressed={mode === 'create'} onClick={() => view('create')}>
          <PenTool />
          Create
        </button>
      </div>
      <div className="header-actions">
        <button
          title="Undo (Ctrl + Z)"
          className="icon undo"
          disabled={!past.length && !busy}
          onClick={() => travel()}
        >
          <Undo2 />
        </button>
        <button
          title="Redo (Ctrl + Shift + Z)"
          className="icon redo"
          disabled={!future.length}
          onClick={() => travel(true)}
        >
          <Redo2 />
        </button>
        <i className="sep" />
        {parkRoute && (
          <button className="xkcd-open" onClick={reference} title="View xkcd comparison">
            <GalleryVerticalEnd /> xkcd
          </button>
        )}
        <button
          title="Hold to compare with automatic layout"
          aria-pressed={compare}
          className="compare"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            patch({ compare: true })
          }}
          onPointerUp={() => patch({ compare: false })}
          onPointerCancel={() => patch({ compare: false })}
          onKeyDown={(e) => {
            if (e.key === ' ') patch({ compare: true })
          }}
          onKeyUp={() => patch({ compare: false })}
        >
          <FlipHorizontal2 />
          <span>Compare</span>
        </button>
        <div className="pop-holder">
          <button className="export" onClick={() => setMenu(menu === 'export' ? '' : 'export')}>
            <Download />
            Export
            <ChevronDown />
          </button>
          {menu === 'export' && (
            <div className="dropdown right">
              {action(<ImageDown />, 'Export SVG', saveSvg)}
              {action(<FileJson2 />, 'Download project JSON', () =>
                download(JSON.stringify(p, null, 2), p.title + '.json', 'application/json'),
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
function Actors({ edit }: { edit: () => void }) {
  const { project: p, selection, hidden, hovered, mutedLocations } = useStudio()
  const [collapsed, collapse] = useState<string[]>([])
  const [list, setList] = useState<'actors' | 'events'>('actors')
  const { actors, locations, intervals } = p.story
  const tree = (parent: string, level: number): ReactNode =>
    locations
      .filter((l) => l.parentId === parent)
      .map((l) => {
        const nested = locations.some((a) => a.parentId === l.id)
        const hide = mutedLocations.includes(l.id)
        return (
          <div key={l.id}>
            <button
              className={'location-row' + (hide ? ' hidden-item' : '')}
              style={{ paddingLeft: level * 20 + 11 }}
              title={nested ? 'Expand or collapse' : 'Toggle location outline'}
              onClick={() =>
                nested
                  ? collapse(toggle(collapsed, l.id))
                  : patch({ mutedLocations: toggle(mutedLocations, l.id) })
              }
            >
              {nested ? (
                <>
                  {collapsed.includes(l.id) ? <ChevronRight /> : <ChevronDown />}
                  <FolderOpen />
                </>
              ) : (
                <i style={{ background: tint(p, l.id) }} />
              )}
              <span>{l.name}</span>
              {!nested && hide && <EyeOff />}
            </button>
            {!collapsed.includes(l.id) && tree(l.id, level + 1)}
          </div>
        )
      })
  return (
    <aside className="left-panel">
      <div className="left-scroll">
        <div className="left-tabs">
          <button aria-pressed={list === 'actors'} onClick={() => setList('actors')}>
            <Users />
            Characters
          </button>
          <button aria-pressed={list === 'events'} onClick={() => setList('events')}>
            <Layers2 />
            Scenes
          </button>
        </div>
        {list === 'actors' ? (
          <>
            <div className="side-section">
              <div className="side-heading">
                Tracks <span className="count">{actors.length}</span>
                <button className="icon" title="Edit story data" onClick={edit}>
                  <Plus />
                </button>
              </div>
              {actors.map((a) => {
                const hide = hidden.includes(a.id)
                return (
                  <div
                    key={a.id}
                    className={
                      'actor-row' +
                      (selection?.actorId === a.id || hovered === a.id ? ' selected' : '') +
                      (hide ? ' hidden-item' : '')
                    }
                    onMouseEnter={() => patch({ hovered: a.id })}
                    onMouseLeave={() => patch({ hovered: '' })}
                  >
                    <button
                      className="actor"
                      data-person={a.id}
                      onClick={() => {
                        const i = read().layout?.order.findIndex((o) => o.includes(a.id)) ?? 0
                        if (read().tool === 'link' && selection && selection.actorId !== a.id) {
                          patch({ partner: a.id, hidden: hidden.filter((id) => id !== a.id) })
                        } else
                          patch({
                            selection:
                              selection?.actorId === a.id ? null : { actorId: a.id, index: Math.max(i, 0) },
                            hidden: hidden.filter((id) => id !== a.id),
                            selectedNote: '',
                          })
                      }}
                    >
                      <svg width="27" height="15" viewBox="0 0 27 15">
                        <path
                          d="M1 7.5h25"
                          stroke={a.color}
                          strokeWidth={2.6}
                          strokeDasharray={a.dashed ? '4 3' : undefined}
                        />
                        <circle cx="13.5" cy="7.5" r="4" fill={a.color} />
                      </svg>
                      <span>{a.name}</span>
                    </button>
                    <button
                      className="icon visible"
                      title={(hide ? 'Show ' : 'Hide ') + a.name}
                      onClick={() =>
                        patch({
                          hidden: toggle(hidden, a.id),
                          selection: selection?.actorId === a.id ? null : selection,
                        })
                      }
                    >
                      {hide ? <EyeOff /> : <Eye />}
                    </button>
                  </div>
                )
              })}
            </div>
            <div className="side-section">
              <div className="side-heading">
                Locations
                <MapPin />
              </div>
              {tree(locations.find((l) => !l.parentId)?.id || '', 0)}
            </div>
          </>
        ) : (
          <div className="side-section events">
            {intervals.map((t, i) => (
              <div key={t.id}>
                <h4>
                  <small>{String(i + 1).padStart(2, '0')}</small>
                  {t.name}
                </h4>
                {p.story.sessions
                  .filter((s) => s.start <= t.start && s.end > t.start)
                  .map((s) => (
                    <button
                      title="Select this scene"
                      key={s.id}
                      onClick={() => patch({ selection: { actorId: s.actorIds[0], index: i } })}
                    >
                      {locations.find((l) => l.id === s.locationId)?.name}
                      <span>{s.actorIds.map((id) => actors.find((a) => a.id === id)?.name).join(', ')}</span>
                    </button>
                  ))}
              </div>
            ))}
          </div>
        )}
      </div>
      <button className="data-edit" onClick={edit}>
        <FilePenLine />
        Edit story data
      </button>
    </aside>
  )
}
function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: () => void }) {
  return (
    <button className="switchrow" role="switch" aria-label={label} aria-checked={checked} onClick={onChange}>
      {label}
      <i />
    </button>
  )
}
function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  apply,
  unit = '',
}: {
  label: string
  value: number
  min: number
  max: number
  step?: number
  apply: (n: number) => void
  unit?: string
}) {
  const [val, set] = useState(value)
  useEffect(() => set(value), [value])
  return (
    <label className="slider">
      <span>
        {label}
        <output>
          {Math.round(val * 100) / 100}
          {unit}
        </output>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={val}
        onChange={(e) => set(Number(e.target.value))}
        onPointerUp={(e) => apply(Number(e.currentTarget.value))}
        onKeyUp={(e) => apply(Number(e.currentTarget.value))}
        aria-label={label}
        style={{
          background:
            'linear-gradient(90deg,var(--teal) ' + ((val - min) * 100) / (max - min) + '%,#e5e9ea 0)',
        }}
      />
    </label>
  )
}
function Settings() {
  const { project: p, selection, labels, guides, contours } = useStudio()
  const a = p.story.actors.find((a) => a.id === selection?.actorId)
  const s = p.settings
  const set = (fields: Partial<Project['settings']>) => commit({ ...p, settings: { ...s, ...fields } })
  const style = (fields: Partial<Actor>) =>
    commit({
      ...p,
      story: { ...p.story, actors: p.story.actors.map((ac) => (ac === a ? { ...ac, ...fields } : ac)) },
    })
  if (a && selection) {
    const loc = sessionAt(p, a.id, selection.index)?.locationId
    return (
      <div className="properties">
        <section>
          <div className="side-heading">
            <i className="dot" style={{ background: a.color }} />
            {a.name}
            <button className="icon" title="Clear selection" onClick={() => patch({ selection: null })}>
              <X />
            </button>
          </div>
          <p>
            {p.story.intervals[selection.index].name} ·
            {p.story.locations.find((l) => l.id === loc)?.name || 'Offstage'}
          </p>
          <label className="color-control">
            Line color{' '}
            <span>
              <input
                type="color"
                aria-label="Line color"
                key={a.id}
                value={a.color}
                onChange={(e) => style({ color: e.currentTarget.value })}
              />
              {a.color}
            </span>
          </label>
          <div className="swatches">
            {['#087c70', '#dc602c', '#3558ba', '#905497', '#ac7918', '#b64369'].map((c) => (
              <button key={c} title={c} style={{ background: c }} onClick={() => style({ color: c })}>
                {a.color.toLowerCase() === c && <Check />}
              </button>
            ))}
          </div>
          <Slider
            label="Line width"
            min={1}
            max={9}
            step={0.5}
            value={a.width ?? s.baseLineWidth ?? 4}
            unit=" px"
            apply={(width) => style({ width })}
          />
          <Switch label="Dashed" checked={!!a.dashed} onChange={() => style({ dashed: !a.dashed })} />
        </section>
        <section>
          <div className="side-heading">Appearances</div>
          {p.story.intervals.map((i, k) => {
            const session = sessionAt(p, a.id, k)
            return (
              <button
                key={i.id}
                onClick={() => patch({ selection: { ...selection, index: k } })}
                className={'appearance' + (k === selection.index ? ' here' : '')}
              >
                <small>{String(k + 1).padStart(2, '0')}</small>
                {i.name}
                <span>{p.story.locations.find((l) => l.id === session?.locationId)?.name || '—'}</span>
              </button>
            )
          })}
        </section>
      </div>
    )
  }
  return (
    <div className="properties">
      <section>
        <div className="side-heading">Display</div>
        <Switch
          label="Location outlines"
          checked={contours}
          onChange={() => patch({ contours: !contours })}
        />
        <Switch label="Character labels" checked={labels} onChange={() => patch({ labels: !labels })} />
        <Switch label="Time guides" checked={guides} onChange={() => patch({ guides: !guides })} />
      </section>
      <section>
        <div className="side-heading">
          Layout
          <button
            className="icon"
            title="Restore defaults"
            onClick={() => set({ baseLineWidth: 4, innerGapFactor: 3, outerGapMinFactor: 9 })}
          >
            <RotateCcw />
          </button>
        </div>
        <Slider
          label="Base line width"
          unit=" px"
          min={2}
          max={7}
          value={s.baseLineWidth || 4}
          apply={(baseLineWidth) => set({ baseLineWidth })}
        />
        <Slider
          label="Within groups"
          min={2}
          max={6}
          unit=" ×"
          value={s.innerGapFactor || 3}
          apply={(innerGapFactor) => set({ innerGapFactor })}
        />
        <Slider
          label="Between groups"
          min={7}
          max={18}
          unit=" ×"
          value={s.outerGapMinFactor || 9}
          apply={(outerGapMinFactor) => set({ outerGapMinFactor })}
        />
      </section>
      <section className="metrics">
        <div className="side-heading">Layout metrics</div>
        <div>
          <span>
            Crossings <b>{read().layout?.metrics.crossings}</b>
          </span>
          <span>
            Wiggles <b>{read().layout?.metrics.wiggles}</b>
          </span>
        </div>
      </section>
    </div>
  )
}
function Inspector() {
  const { project: p, tool, selection, mode, selectedNote } = useStudio()
  const [history, set] = useState(false)
  useEffect(() => set(false), [tool, selection, mode, selectedNote])
  const desc = (e: Edit) => {
    if ('actorId' in e && e.actorId) return p.story.actors.find((a) => a.id === e.actorId)?.name
    if ('actorIds' in e && e.actorIds)
      return e.actorIds.map((id) => p.story.actors.find((a) => a.id === id)?.name).join(', ')
    if (e.type === 'placement') return 'Scene order and height'
    if (e.type === 'scaleGap') return Number(e.factor.toFixed(2)) + '×'
    if ('anchor' in e && e.anchor) return e.type === 'image' ? 'Image' : e.text
    return ''
  }
  return (
    <aside className="right-panel">
      <div className="left-tabs">
        <button aria-pressed={!history} onClick={() => set(false)}>
          <SlidersHorizontal />
          Properties
        </button>
        <button aria-pressed={history} onClick={() => set(true)}>
          <History />
          History
        </button>
      </div>
      <div className="inspector-content">
        {history ? (
          <div className="history-list">
            <div className="side-heading">
              Edits <span className="count">{p.edits.length}</span>
            </div>
            {p.edits
              .slice()
              .reverse()
              .map((e) => (
                <div key={e.id} className={e.enabled === false ? 'off' : ''}>
                  <button
                    title={e.enabled === false ? 'Enable' : 'Disable'}
                    className="icon"
                    onClick={() => updateEdit(e.id, { enabled: e.enabled === false })}
                  >
                    {e.enabled === false ? <EyeOff /> : <Eye />}
                  </button>
                  <span>
                    {editNames[e.type]}
                    <small>{desc(e)}</small>
                  </span>
                  <button title="Delete edit" className="icon" onClick={() => updateEdit(e.id)}>
                    <Trash2 />
                  </button>
                </div>
              ))}
            <p>Disable individual edits here or hold Compare to see the automatic layout.</p>
          </div>
        ) : tool === 'select' || tool === 'pan' ? (
          <Settings />
        ) : (
          <ToolOptions key={tool} />
        )}
      </div>
    </aside>
  )
}

function App() {
  const s = useStudio(),
    { project: p, tool, mode, layout, base, compare } = s
  const [dialog, setDialog] = useState<'data' | 'help' | 'xkcd' | ''>(() =>
    parkRoute && new URLSearchParams(location.search).get('compare') === 'xkcd' ? 'xkcd' : '',
  )
  const reference = (show: boolean) => {
    const url = new URL(location.href)
    if (show) url.searchParams.set('compare', 'xkcd')
    else url.searchParams.delete('compare')
    history.replaceState(history.state, '', url)
    setDialog(show ? 'xkcd' : '')
  }
  const [left, showLeft] = useState(!parkRoute && window.innerWidth >= 940)
  const [right, showRight] = useState(!parkRoute && window.innerWidth >= 1080)
  const [narrow, small] = useState(window.innerWidth < 940)
  useEffect(() => {
    if (!narrow && parkRoute && (s.selectedNote || (tool === 'select' && s.selection))) showRight(true)
  }, [narrow, s.selectedNote, s.selection, tool])
  useEffect(() => {
    const resize = () => {
      const compact = innerWidth < 940
      small(compact)
      if (compact) {
        showLeft(false)
        showRight(false)
      }
    }
    const key = (e: KeyboardEvent) => {
      if (
        dialog ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      )
        return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        travel(e.shiftKey)
      }
      if (e.key === 'Escape') {
        choose('select')
        patch({ selection: null })
        if (innerWidth < 940) {
          showLeft(false)
          showRight(false)
        }
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        download(JSON.stringify(read().project, null, 2), read().project.title + '.json', 'application/json')
      }
    }
    window.addEventListener('resize', resize)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('resize', resize)
      window.removeEventListener('keydown', key)
    }
  }, [dialog])
  const shown = useMemo(() => (compare ? { ...p, edits: [] } : p), [p, compare])
  const edit = () => setDialog('data')
  const tools = (group: Action[]) =>
    group.map(([id, name, Icon]) => (
      <button
        key={id}
        aria-label={name}
        data-tool={id}
        title={name}
        aria-pressed={tool === id}
        onClick={() => {
          choose(id)
          if (id !== 'select' && id !== 'pan' && !narrow) showRight(true)
        }}
      >
        <Icon />
        <span>{name}</span>
      </button>
    ))
  const name = [...common, ...explore, ...create].find((t) => t[0] === tool)?.[1]
  return (
    <div className="studio">
      <Head edit={edit} help={() => setDialog('help')} reference={() => reference(true)} />
      {dialog === 'xkcd' && <XkcdComparison close={() => reference(false)} />}
      <div className="workspace">
        {narrow && (left || right) && (
          <div
            className="shadow-screen"
            onClick={() => {
              showLeft(false)
              showRight(false)
            }}
          />
        )}
        {left && <Actors edit={edit} />}
        <main className="center">
          <div className="tools">
            <button
              className="icon pane-btn"
              title="Character panel"
              onClick={() => {
                showLeft(!left)
                if (narrow) showRight(false)
              }}
            >
              <PanelLeft />
            </button>
            <div className="tool-group">
              {tools(common)}
              <i className="sep" />
              {tools(mode === 'explore' ? explore : create)}
            </div>
            <button
              className="icon pane-btn"
              title="Properties panel"
              onClick={() => {
                showRight(!right)
                if (narrow) showLeft(false)
              }}
            >
              <PanelRight />
            </button>
          </div>
          {layout && base ? (
            <Canvas project={shown} layout={compare ? base : layout} normal={layout} base={base} />
          ) : (
            <div className="loading">
              {s.busy ? (
                <>
                  <LoaderCircle className="spin" />
                  Computing layout…
                </>
              ) : (
                <button onClick={restore}>Reload</button>
              )}
            </div>
          )}
        </main>
        {right && <Inspector />}
      </div>
      <footer className="foot">
        <span>
          <i /> {mode === 'explore' ? 'Explore' : 'Create'}
        </span>
        <i className="sep" />
        <span>
          {p.story.actors.length} {p.story.actors.length === 1 ? 'character' : 'characters'}
        </span>
        <span>
          {p.story.intervals.length} {p.story.intervals.length === 1 ? 'interval' : 'intervals'}
        </span>
        <span>
          {p.story.sessions.length} {p.story.sessions.length === 1 ? 'group' : 'groups'}
        </span>
        <div />
        <span className="tip">
          {tool !== 'select'
            ? name + ' · Esc to exit'
            : p.story.actors.some((a) => a.injuryAt != null)
              ? '✧ Injured  ● Killed  ○ Trapped or freed  ┄ Time trapped'
              : 'Select a line to inspect it. Scroll to zoom.'}
        </span>
        <button onClick={() => setDialog('help')} title="Help">
          <CircleHelp />
          Help
        </button>
      </footer>
      {(s.message || s.error) && (
        <div className={'toast' + (s.error ? ' warn' : '')} role="status">
          {s.error ? <TriangleAlert /> : <Info />}
          {s.error || s.message}
          <button className="icon" title="Close" onClick={() => patch({ message: '', error: '' })}>
            <X />
          </button>
        </div>
      )}
      {dialog === 'data' && (
        <StoryEditor
          project={p}
          onClose={() => setDialog('')}
          onSave={async (pr) => {
            setDialog('')
            if (await commit(pr, true)) notify('Story updated')
          }}
        />
      )}
      {dialog === 'help' && (
        <div className="help-bg" onClick={() => setDialog('')}>
          <article onClick={(e) => e.stopPropagation()}>
            <button className="icon" title="Close help" onClick={() => setDialog('')}>
              <X />
            </button>
            <h2>Using Storyline Studio</h2>
            <h3>Read and explore</h3>
            <p>
              Read time from left to right. Each line follows a character. Nearby lines form groups, and
              shaded areas mark locations. Select a character to see their appearances. Double-click a bundle
              to expand it. Choose Edit story data to add or remove characters or scenes.
            </p>
            <h3>Create and compare</h3>
            <p>
              In Create mode, choose a tool and draw on the canvas or set a range in the properties panel.
              With Space, draw horizontally between two lines, then draw vertically across the selection. Hold
              Compare to see the automatic layout. Open History to disable or delete individual edits.
            </p>
            <h3>Save and import</h3>
            <p>
              This browser saves your edits automatically. Open the project menu in the top left to import
              JSON or XML. Download the project as JSON to keep editing later, or export an SVG to share your
              drawing.
            </p>
            <a href="/fog-harbor.json" download>
              Download sample JSON
            </a>
            {' · '}
            <a href="/examples/fog-harbor.xml" download>
              Download sample XML
            </a>
          </article>
        </div>
      )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
restore()
