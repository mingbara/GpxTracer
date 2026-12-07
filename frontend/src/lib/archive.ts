export const UNDATED = "undated"
export const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone

export interface DateRange {
  from: string
  through: string
}

export interface TimelineDay {
  day: string
  track_count: number
  point_count: number
}

export interface JourneyEntry {
  kind: "stay" | "move" | "observation"
  track_id: string
  started_at: string
  ended_at: string
  point_count: number
  distance_m: number
  position: [number, number]
  path?: [number, number][]
  place?: NamedPlace
  address?: string
}

export interface NamedPlace {
  id: string
  name: string
  latitude: number
  longitude: number
}

export function journeyPlaceName(entry: JourneyEntry) {
  return entry.place?.name ?? entry.address ?? "Unknown Location"
}

export interface DayJourney {
  entries: JourneyEntry[]
  stay_count: number
  distance_m: number
  moving_seconds: number
}

export type ArchiveFilter = DateRange | typeof UNDATED

export function localDay(timestamp: string) {
  const date = new Date(timestamp)
  return [
    String(date.getFullYear()).padStart(4, "0"),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-")
}

export function filterKey(filter?: ArchiveFilter) {
  if (!filter || filter === UNDATED) return filter ?? ""
  return `${filter.from}:${filter.through}`
}

export function rangeBounds(range: DateRange) {
  const start = new Date(`${range.from}T00:00:00`)
  const end = new Date(`${range.through}T00:00:00`)
  end.setDate(end.getDate() + 1)
  end.setHours(0, 0, 0, 0)
  return { start, end }
}

export function rangeParams(filter: ArchiveFilter) {
  if (filter === UNDATED) return new URLSearchParams()
  const { start, end } = rangeBounds(filter)
  return new URLSearchParams({ start: start.toISOString(), end: end.toISOString() })
}
