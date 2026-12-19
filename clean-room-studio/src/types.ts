export type Actor = {
  id: string
  name: string
  color: string
  width?: number
  dashed?: boolean
  shortName?: string
  endMark?: 'solid' | 'open'
  interruption?: Range
  injuryAt?: number
}
export type Location = { id: string; name: string; parentId: string | null }
export type Range = { start: number; end: number }
export type Interval = Range & { id: string; name: string; chapter?: string }
export type Session = Range & { id: string; locationId: string; actorIds: string[] }
export type Story = { actors: Actor[]; locations: Location[]; intervals: Interval[]; sessions: Session[] }
export type Anchor = {
  type: 'gap' | 'point'
  time: number
  fraction?: number
  upperLocationId?: string
  lowerLocationId?: string
  y?: number
}
export type EditBody =
  | { type: 'placement'; slots: Record<string, number>; nameTimes?: Record<string, number[]> }
  | ({ type: 'drag' | 'shift'; actorId: string; above: string[]; below: string[] } & Range)
  | { type: 'straighten'; actorId: string }
  | { type: 'bundle'; sessionId: string }
  | { type: 'bend'; sessionId: string; referenceId: string; direction: 'up' | 'down'; distance: number }
  | ({
      type: 'scaleGap'
      factor: number
      freezeOutside: boolean
      upperLocationId?: string
      lowerLocationId?: string
      upperActorId?: string
      lowerActorId?: string
    } & Range)
  | ({ type: 'curve'; actorId: string; points: { time: number; y: number }[] } & Range)
  | ({ type: 'twine' | 'merge' | 'connect'; actorIds: string[] } & Range)
  | {
      type: 'label' | 'rect' | 'ellipse' | 'image'
      text: string
      anchor: Anchor
      sessionId?: string
      color?: string
      size?: number
      angle?: number
    }
export type Edit = EditBody & { id: string; enabled?: boolean }
export type Project = {
  title: string
  version: number
  format?: string
  story: Story
  edits: Edit[]
  settings: {
    presentation?: 'print'
    locationChildOrder?: Record<string, string[]>
    baseLineWidth?: number
    innerGapFactor?: number
    outerGapMinFactor?: number
  }
}
export type Layout = {
  order: string[][]
  y: Record<string, number>[]
  metrics: { crossings: number; wiggles: number }
  bounds: Record<string, { top: number; bottom: number }>[]
  revision: number
}
export type Tool =
  | 'select'
  | 'drag'
  | 'straighten'
  | 'bundle'
  | 'shift'
  | 'bend'
  | 'scaleGap'
  | 'curve'
  | 'link'
  | 'label'
  | 'pan'
export type Selection = { actorId: string; index: number }
