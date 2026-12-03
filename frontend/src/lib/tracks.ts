export interface Point {
  lat: number
  lon: number
  elevation: number | null
  time: string | null
}

export interface Segment {
  kind: "track" | "route" | "waypoint"
  points: Point[]
}

export interface TrackSummary {
  id: string
  file_name: string
  name: string
  size_bytes: number
  point_count: number
  distance_m: number
  ascent_m: number | null
  started_at: string | null
  ended_at: string | null
  imported_at: string
}

export interface Track extends TrackSummary {
  segments: Segment[]
}

export interface HistoryEvent {
  id: number
  operation: "import" | "export" | "delete"
  track_id: string | null
  file_name: string | null
  size_bytes: number | null
  error: string | null
  created_at: string
}

export interface HistoryPage {
  events: HistoryEvent[]
  next_before: number | null
}

const dateFormatter = new Intl.DateTimeFormat("zh-TW", {
  year: "numeric", month: "2-digit", day: "2-digit",
})
const timeFormatter = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
})
const numberFormatter = new Intl.NumberFormat("zh-TW")

export const formatDate = (date: string | number) => dateFormatter.format(new Date(date))
export const formatTime = (date: string | number) => timeFormatter.format(new Date(date))
export const formatNumber = (number: number) => numberFormatter.format(number)

export function formatDuration(start: string | null, end: string | null) {
  if (start === null || end === null) return "—"
  const seconds = Math.max(0, Math.round((Date.parse(end) - Date.parse(start)) / 1000))
  return formatElapsedSeconds(seconds)
}

export function formatElapsedSeconds(seconds: number) {
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor(seconds / 60) % 60
  if (hours) return `${hours} 小時 ${minutes} 分`
  if (minutes) return `${minutes} 分 ${seconds % 60} 秒`
  return `${seconds} 秒`
}

export function formatFileSize(size: number) {
  if (size < 1024) return `${size} B`
  if (size < 1024 ** 2) return `${(size / 1024).toFixed(1)} KB`
  return `${(size / 1024 ** 2).toFixed(1)} MB`
}

export interface MapTrack {
  id: string
  segments: { kind: Segment["kind"]; points: [number, number][] }[]
}

export interface ArchiveMap {
  tracks: MapTrack[]
  sampled: boolean
}
