import { rangeParams, timeZone, type ArchiveFilter, type DateRange, type DayJourney, type NamedPlace, type TimelineDay } from "./archive"
import type { InsightDay } from "./insights"
import type { ReplayDay } from "./replay"
import type { ArchiveMap, HistoryPage, TrackSummary } from "./tracks"

export interface ArchiveCalendar {
  days: string[]
  has_undated: boolean
}

export interface TrackPage {
  tracks: TrackSummary[]
  next_before: string | null
}

async function request(path: string, options?: RequestInit) {
  let response: Response
  try {
    response = await fetch(`/api${path}`, options)
  } catch (error) {
    if (options?.signal?.aborted) throw error
    throw new Error("無法連線至 GPX 伺服器，請稍後重試。")
  }

  if (!response.ok) {
    const body = await response.json().catch(() => null)
    throw new Error(body?.message ?? `伺服器無法完成操作（${response.status}）。`)
  }

  return response
}

export async function getCalendar(signal: AbortSignal): Promise<ArchiveCalendar> {
  const query = new URLSearchParams({ tz: timeZone })
  return (await request(`/archive/days?${query}`, { signal })).json()
}

export async function listTracks(filter: ArchiveFilter, before: string | null, signal: AbortSignal): Promise<TrackPage> {
  const query = rangeParams(filter)
  if (before) query.set("before", before)
  return (await request(`/archive/tracks?${query}`, { signal })).json()
}

export async function getArchiveMap(filter: ArchiveFilter, signal: AbortSignal): Promise<ArchiveMap> {
  const query = rangeParams(filter)
  return (await request(`/archive/map?${query}`, { signal })).json()
}

export async function getTimeline(range: DateRange, signal: AbortSignal): Promise<TimelineDay[]> {
  const query = rangeParams(range)
  query.set("tz", timeZone)
  return (await request(`/archive/timeline?${query}`, { signal })).json()
}

export async function getDayJourney(day: string, signal: AbortSignal): Promise<DayJourney> {
  const query = rangeParams({ from: day, through: day })
  return (await request(`/archive/journey?${query}`, { signal })).json()
}

export interface ReverseLookup {
  label: string | null
  pending: boolean
}

export async function getStopAddresses(positions: [number, number][], signal: AbortSignal): Promise<ReverseLookup[]> {
  return (await request("/places/reverse", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ positions }),
    signal,
  })).json()
}

export async function getReplayDay(day: string, signal: AbortSignal): Promise<ReplayDay> {
  const query = rangeParams({ from: day, through: day })
  return (await request(`/archive/replay?${query}`, { signal })).json()
}

export async function savePlaceName(position: [number, number], name: string): Promise<NamedPlace> {
  return (await request("/places", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ position, name }),
  })).json()
}

export async function getInsights(range: DateRange, signal: AbortSignal): Promise<InsightDay[]> {
  const query = rangeParams(range)
  query.set("tz", timeZone)
  return (await request(`/archive/insights?${query}`, { signal })).json()
}

export async function getTrackSummary(id: string): Promise<TrackSummary> {
  return (await request(`/tracks/${id}/summary`)).json()
}

export async function importTrack(file: File): Promise<TrackSummary> {
  const body = new FormData()
  body.append("file", file)
  return (await request("/tracks", { method: "POST", body })).json()
}

export async function exportTrack(track: TrackSummary) {
  const response = await request(`/tracks/${track.id}/gpx`, { method: "POST", cache: "no-store" })
  const objectURL = URL.createObjectURL(await response.blob())
  const file = document.createElement("a")
  file.href = objectURL
  file.download = /\.gpx$/i.test(track.file_name) ? track.file_name : `${track.file_name}.gpx`
  document.body.append(file)
  file.click()
  file.remove()
  window.setTimeout(() => URL.revokeObjectURL(objectURL), 30_000)
}

export async function deleteTrack(id: string): Promise<void> {
  await request(`/tracks/${id}`, { method: "DELETE" })
}

export type HistoryOrder = "newest" | "file_name"

interface HistoryQuery {
  before: number | null
  fileName: string
  order: HistoryOrder
  exact: boolean
}

export async function listHistory({ before, fileName, order, exact }: HistoryQuery, signal: AbortSignal): Promise<HistoryPage> {
  const query = new URLSearchParams()
  if (before !== null) query.set("before", String(before))
  if (fileName) query.set("file_name", fileName)
  if (exact) query.set("exact", "true")
  if (order !== "newest") query.set("order", order)
  return (await request(`/history?${query}`, { signal })).json()
}
