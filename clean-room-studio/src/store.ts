import { create } from 'zustand'
import { get, set } from 'idb-keyval'
import example from '../fog-harbor.json'
import jurassic from '../examples/jurassic-park.json'
import type { Edit, EditBody, Layout, Project, Tool, Selection } from './types'
export const demo = example as Project
export const park = jurassic as Project
const params = new URLSearchParams(globalThis.location?.search)
export const parkRoute = params.get('example') === 'jurassic-park'
export const autoRoute = parkRoute && params.get('view') === 'auto'
export const startingProject = parkRoute ? (autoRoute ? { ...park, edits: [] } : park) : demo
const cache = new Map<string, Layout>()
let revision = 0
let abort: AbortController | undefined
export const layoutTypes = new Set(['shift', 'drag', 'bend', 'straighten', 'bundle', 'scaleGap', 'placement'])
export const editNames: Record<Edit['type'], string> = {
  placement: 'Scene placement',
  shift: 'Reorder',
  drag: 'Drag',
  bend: 'Shift scene',
  straighten: 'Straighten',
  bundle: 'Bundle',
  scaleGap: 'Space',
  twine: 'Twine',
  connect: 'Connect',
  merge: 'Merge',
  curve: 'Redraw',
  label: 'Text annotation',
  rect: 'Rectangle',
  ellipse: 'Ellipse',
  image: 'Insert image',
}
export const uid = () => 'e' + crypto.getRandomValues(new Uint32Array(2)).join('')
export const active = (p: Project) => p.edits.filter((e) => e.enabled !== false)
export const when = (p: Project, i: number) => p.story.intervals[i]
export function sessionAt(p: Project, actor: string, i: number) {
  const t = when(p, i)?.start
  return p.story.sessions.find((s) => s.start <= t && s.end > t && s.actorIds.includes(actor))
}
type Mode = 'explore' | 'create'
type Frame = { project: Project; layout: Layout; base: Layout }
type UI = {
  mode: Mode
  tool: Tool
  selection: Selection | null
  hovered: string
  hidden: string[]
  mutedLocations: string[]
  compare: boolean
  error: string
  message: string
  busy: boolean
  saved: boolean
  contours: boolean
  labels: boolean
  guides: boolean
  past: Frame[]
  future: Frame[]
  zoom: number
  offset: number
  panY: number
  relation: 'twine' | 'merge' | 'connect'
  partner: string
  selectedNote: string
}
type State = UI & { project: Project; layout?: Layout; base?: Layout }
const initial = {
  selection: null,
  hovered: '',
  hidden: [],
  mutedLocations: [],
  compare: false,
  zoom: 1,
  offset: 0,
  panY: 0,
  partner: '',
  selectedNote: '',
}
export const useStudio = create<State>(() => ({
  ...initial,
  mode: parkRoute && !autoRoute ? 'create' : 'explore',
  tool: 'select',
  project: startingProject,
  error: '',
  message: '',
  busy: true,
  saved: false,
  contours: true,
  labels: true,
  guides: true,
  past: [],
  future: [],
  relation: 'twine',
}))
export const patch = useStudio.setState
export const read = useStudio.getState
let timer: number
export function notify(message: string) {
  clearTimeout(timer)
  patch({ message })
  timer = window.setTimeout(() => patch({ message: '' }), 3500)
}
export function choose(tool: Tool) {
  patch({ tool, partner: '', selectedNote: '', compare: false, error: '' })
}
export function view(mode: Mode) {
  choose('select')
  patch({ mode })
}
export function fit() {
  patch({ zoom: 1, offset: 0, panY: 0 })
}
export function zoomTo(next: number, center = 0.5) {
  const { zoom, offset, panY } = read()
  const z = Math.max(0.6, Math.min(next, 8))
  patch({
    zoom: z,
    offset: Math.max(0, Math.min(1 - 1 / z, offset + center * (1 / zoom - 1 / z))),
    panY: z <= 1 ? 0 : panY,
  })
}
async function post(path: string, data: unknown, signal?: AbortSignal) {
  const res = await fetch(path, {
    method: 'POST',
    body: JSON.stringify(data),
    headers: { 'Content-Type': 'application/json' },
    signal,
  })
  if (!res.headers.get('content-type')?.includes('json'))
    throw Error('The layout service is unavailable. Check the server and try again.')
  const json = await res.json()
  if (!res.ok) {
    const intervals = json.intervals?.slice(0, 4).join(', ')
    throw Error(
      (json.reason || 'Check the project format and references.') +
        (intervals ? ' Affected intervals include ' + intervals : ''),
    )
  }
  return json
}
export async function solve(p: Project, edits: Edit[], rev: number, signal: AbortSignal) {
  const { story, settings } = p
  const key = JSON.stringify([{ ...story, actors: story.actors.map((a) => a.id) }, settings, edits])
  const cached = cache.get(key)
  if (cached) return cached
  const result: Layout = await post('/layout', { story, settings, edits, revision: rev }, signal)
  if (result.revision !== rev) throw Error('The layout is out of date. Please try again.')
  if (cache.size > 32) cache.delete(cache.keys().next().value!)
  cache.set(key, result)
  return result
}
function snapshot(): Frame {
  const { project, layout, base } = read()
  return { project, layout: layout!, base: base! }
}
// Isolate each worked example from the user's main browser draft.
const previousDraftKey =
  'storyline.project.1' + (parkRoute ? '.jurassic-park' + (autoRoute ? '.auto' : '') : '')
// The English release has separate drafts. An explicit legacy session reads the
// earlier project once and saves changes to an independent working copy.
const legacy = params.get('draft') === 'legacy'
const dbkey = previousDraftKey + (legacy ? '.legacy-copy' : '.en')
function persist(project: Project) {
  document.title = project.title + ' · Storyline Studio'
  patch({ saved: false })
  set(dbkey, project)
    .then(() => {
      if (project === read().project) patch({ saved: true })
    })
    .catch(() => notify('Local save failed. Download the project to keep a backup.'))
}
export async function commit(project: Project, reset = false, record = true) {
  const rev = ++revision
  abort?.abort()
  const { signal } = (abort = new AbortController())
  const prev = snapshot()
  patch({ busy: true, error: '', compare: false })
  try {
    const edits = active(project).filter((e) => layoutTypes.has(e.type))
    const base = await solve(project, [], rev, signal)
    const layout = edits.length ? await solve(project, edits, rev, signal) : base
    if (rev !== revision) return false
    const past = prev.layout && record ? [...read().past.slice(-59), prev] : read().past
    patch({
      project,
      layout,
      base,
      past,
      future: [],
      busy: false,
      ...(reset ? { ...initial, tool: 'select' as const } : {}),
    })
    persist(project)
    for (const e of active(project)) {
      if (e.type === 'merge' || e.type === 'twine') {
        const needsReview = project.story.intervals.some((t, i) => {
          if (t.start >= e.end || t.end <= e.start) return false
          const ranks = e.actorIds.map((id) => layout.order[i].indexOf(id))
          return ranks.includes(-1) || Math.max(...ranks) - Math.min(...ranks) !== ranks.length - 1
        })
        if (needsReview) {
          notify('Some related lines are no longer adjacent. Check the selected intervals in History.')
          break
        }
      }
    }
    return true
  } catch (err) {
    if (rev === revision)
      patch({
        busy: false,
        error:
          err instanceof Error ? err.message : 'Layout failed. Your previous version is still available.',
      })
    return false
  }
}
export function add(body: EditBody) {
  const p = read().project
  return commit({ ...p, edits: [...p.edits, { ...body, id: uid() }] })
}
export function updateEdit(id: string, changes?: Partial<Edit>) {
  const p = read().project
  return commit({
    ...p,
    edits: changes
      ? p.edits.map((e) => (e.id === id ? ({ ...e, ...changes } as Edit) : e))
      : p.edits.filter((e) => e.id !== id),
  })
}
export function travel(redo = false) {
  const { busy, past, future } = read()
  if (busy) {
    abort?.abort()
    revision++
    patch({ busy: false })
    return
  }
  const next = (redo ? future : past).at(-1)
  if (!next) return
  const curr = snapshot(),
    same = curr.project.story.intervals === next.project.story.intervals
  patch({
    ...next,
    ...(same ? {} : initial),
    error: '',
    selectedNote: '',
    partner: '',
    compare: false,
    past: redo ? [...past, curr] : past.slice(0, -1),
    future: redo ? future.slice(0, -1) : [...future, curr],
  })
  persist(next.project)
}
export async function loadFile(file: File) {
  try {
    if (file.size > 8 * 1024 * 1024) throw Error('Select a file up to 8 MB.')
    const project: Project = await post('/import', { content: await file.text() })
    if (await commit(project, true)) notify('Imported ' + project.title)
  } catch (e) {
    patch({ error: (e as Error).message })
  }
}
export async function restore() {
  const stored = await get<Project>(dbkey).catch(() => undefined)
  if (stored && (await commit(stored, true, false))) return
  if (legacy) {
    const previous = await get<Project>(previousDraftKey).catch(() => undefined)
    if (previous && (await commit(previous, true, false))) return
    notify('No previous draft was found. Opening the example.')
  }
  await commit(startingProject, true, false)
}
export function download(data: string, file: string, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }))
  const a = document.createElement('a')
  a.download = file
  a.href = url
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
export function saveSvg() {
  const svg = document.querySelector<SVGSVGElement>('#drawing')
  if (!svg) return
  const copy = svg.cloneNode(true) as SVGSVGElement
  copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  copy.setAttribute('viewBox', svg.dataset.fullview!)
  copy.setAttribute('width', svg.dataset.fullview!.split(' ')[2])
  copy.setAttribute('height', svg.dataset.fullview!.split(' ')[3])
  copy.querySelectorAll('[data-export]').forEach((n) => n.removeAttribute('style'))
  copy.querySelectorAll('[data-ui]').forEach((n) => n.remove())
  copy.querySelectorAll('[data-fade]').forEach((n) => n.removeAttribute('opacity'))
  download(new XMLSerializer().serializeToString(copy), read().project.title + '.svg', 'image/svg+xml')
}
