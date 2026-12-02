import { useEffect, useMemo, useRef, useState } from "react"
import { getArchiveMap, getCalendar, listTracks, type ArchiveCalendar, type TrackPage } from "./api"
import { filterKey, UNDATED, type ArchiveFilter } from "./archive"
import type { ArchiveMap } from "./tracks"

type Result<T> = { key: string; data: T }

export function useArchive(filter: ArchiveFilter | undefined, revision: number) {
  const [calendar, setCalendar] = useState<ArchiveCalendar>()
  const [calendarError, setCalendarError] = useState("")
  const [page, setPage] = useState<Result<TrackPage>>()
  const [map, setMap] = useState<Result<ArchiveMap>>()
  const [listError, setListError] = useState("")
  const [mapError, setMapError] = useState("")
  const [loadingMore, setLoadingMore] = useState(false)
  const nextRequest = useRef<AbortController>(null)
  const latest = calendar?.days[0]
  const hasUndated = calendar?.has_undated
  const selection = useMemo<ArchiveFilter | undefined>(() => filter ?? (latest
    ? { from: latest, through: latest } : hasUndated ? UNDATED : undefined), [filter, latest, hasUndated])
  const scope = filterKey(selection)
  const key = `${scope}:${revision}`
  const current = page?.key === key ? page.data : undefined
  const currentMap = map?.key === key ? map.data : undefined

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
    setListError("")
    setMapError("")
    setLoadingMore(false)
    if (!selection) return

    const controller = new AbortController()
    listTracks(selection, null, controller.signal).then((data) => {
      if (!controller.signal.aborted) setPage({ key, data })
    }).catch((error: Error) => {
      if (!controller.signal.aborted) setListError(error.message)
    })
    getArchiveMap(selection, controller.signal).then((data) => {
      if (!controller.signal.aborted) setMap({ key, data })
    }).catch((error: Error) => {
      if (!controller.signal.aborted) setMapError(error.message)
    })
    return () => {
      controller.abort()
      nextRequest.current?.abort()
    }
  }, [selection, key])

  async function loadMore() {
    if (!selection || !current?.next_before || loadingMore) return

    const controller = new AbortController()
    nextRequest.current = controller
    setLoadingMore(true)
    setListError("")
    try {
      const next = await listTracks(selection, current.next_before, controller.signal)
      if (!controller.signal.aborted) {
        setPage({ key, data: { ...next, tracks: [...current.tracks, ...next.tracks] } })
      }
    } catch (error) {
      if (!controller.signal.aborted) setListError((error as Error).message)
    } finally {
      if (!controller.signal.aborted) setLoadingMore(false)
    }
  }

  return { calendar, calendarError, latest, selection, scope, current, currentMap, listError, mapError, loadingMore, loadMore }
}
