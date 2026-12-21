import { useEffect, useMemo, useState } from "react"
import { getArchiveMap, getCalendar, getTimeline, type ArchiveCalendar } from "./api"
import { filterKey, UNDATED, type ArchiveFilter, type TimelineDay } from "./archive"
import type { ArchiveMap } from "./tracks"

type LoadResult<T> = { key: string; data?: T; error?: string }

export function useArchive(filter: ArchiveFilter | undefined, revision: number) {
  const [calendar, setCalendar] = useState<ArchiveCalendar>()
  const [calendarError, setCalendarError] = useState("")
  const [timeline, setTimeline] = useState<LoadResult<TimelineDay[]>>()
  const latest = calendar?.days[0]
  const hasUndated = calendar?.has_undated
  const selection = useMemo<ArchiveFilter | undefined>(() => filter ?? (latest
    ? { from: latest, through: latest } : hasUndated ? UNDATED : undefined), [filter, latest, hasUndated])
  const scope = filterKey(selection)
  const timelineKey = `${scope}:${revision}`
  const currentTimeline = timeline?.key === timelineKey ? timeline : undefined
  const overview = useArchiveMap(selection, revision)

  useEffect(() => {
    const controller = new AbortController()
    setCalendarError("")
    getCalendar(controller.signal).then((value) => {
      if (!controller.signal.aborted) setCalendar(value)
    }).catch((error: Error) => {
      if (!controller.signal.aborted) setCalendarError(error.message)
    })
    return () => controller.abort()
  }, [revision])

  useEffect(() => {
    if (!selection || selection === UNDATED) return

    const controller = new AbortController()
    getTimeline(selection, controller.signal).then((data) => {
      if (!controller.signal.aborted) setTimeline({ key: timelineKey, data })
    }).catch((error: Error) => {
      if (!controller.signal.aborted) setTimeline({ key: timelineKey, error: error.message })
    })
    return () => controller.abort()
  }, [selection, timelineKey])

  return { calendar, calendarError, latest, selection, scope, overview, timeline: currentTimeline }
}

export function useArchiveMap(selection: ArchiveFilter | undefined, revision: number) {
  const [result, setResult] = useState<LoadResult<ArchiveMap>>()
  const key = `${filterKey(selection)}:${revision}`

  useEffect(() => {
    if (!selection) return

    const controller = new AbortController()
    getArchiveMap(selection, controller.signal).then((data) => {
      if (!controller.signal.aborted) setResult({ key, data })
    }).catch((error: Error) => {
      if (!controller.signal.aborted) setResult({ key, error: error.message })
    })
    return () => controller.abort()
  }, [selection, key])

  return result?.key === key ? result : undefined
}
