import { vi, it, expect, afterEach } from 'vitest'
import { commit, read, travel, demo } from './store'
import type { Project } from './types'
vi.mock('idb-keyval', () => ({ get: vi.fn(), set: vi.fn().mockResolvedValue(undefined) }))
const project = (n: number): Project => ({
  ...demo,
  edits: [],
  title: 'Test ' + n,
  settings: { baseLineWidth: n },
})
const replies = new Map<number, () => void>()
function mockFetch() {
  vi.stubGlobal('document', { title: '' })
  vi.stubGlobal(
    'fetch',
    vi.fn((_url, init) => {
      const { revision, settings } = JSON.parse(init.body)
      // Simulate a response already in transit when AbortController is invoked.
      return new Promise<Response>((resolve) =>
        replies.set(settings.baseLineWidth, () => {
          resolve(
            Response.json({ revision, order: [], y: [], bounds: [], metrics: { crossings: 0, wiggles: 0 } }),
          )
        }),
      )
    }),
  )
}
afterEach(() => {
  vi.unstubAllGlobals()
  replies.clear()
})
it('the new project wins when network responses arrive in reverse order', async () => {
  mockFetch()
  const a = commit(project(2)),
    b = commit(project(3))
  replies.get(3)!()
  expect(await b).toBe(true)
  replies.get(2)!()
  expect(await a).toBe(false)
  expect(read().project.title).toBe('Test 3')
  expect(read().error).toBe('')
})
it('undo during pending layout prevents a late overwrite', async () => {
  mockFetch()
  const before = read().project
  const c = commit(project(4))
  travel()
  replies.get(4)!()
  expect(await c).toBe(false)
  expect(read().project).toBe(before)
  expect(read().busy).toBe(false)
})
it('a rejected layout leaves the prior drawing available', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(Response.json({ reason: 'Ordering conflict' }, { status: 409 })),
  )
  const before = read().project
  expect(await commit(project(7))).toBe(false)
  expect(read().error).toBe('Ordering conflict')
  expect(read().project).toBe(before)
})
