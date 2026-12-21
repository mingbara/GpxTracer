import { useEffect, useRef, useState } from "react"
import { listTracks, type TrackPage } from "./api"
import { filterKey, type ArchiveFilter } from "./archive"

export function useTrackPage(selection: ArchiveFilter | undefined, revision: number) {
  const [result, setResult] = useState<{ key: string; page?: TrackPage; error?: string }>()
  const [loadingMore, setLoadingMore] = useState(false)
  const pendingPage = useRef<AbortController>(null)
  const key = `${filterKey(selection)}:${revision}`
  const current = result?.key === key ? result : undefined

  useEffect(() => {
    setLoadingMore(false)
    if (!selection) return

    const controller = new AbortController()
    listTracks(selection, null, controller.signal).then((page) => {
      if (!controller.signal.aborted) setResult({ key, page })
    }).catch((error: Error) => {
      if (!controller.signal.aborted) setResult({ key, error: error.message })
    })
    return () => {
      controller.abort()
      pendingPage.current?.abort()
      pendingPage.current = null
    }
  }, [selection, key])

  async function loadMore() {
    const page = current?.page
    if (!selection || !page?.next_before || pendingPage.current) return

    const controller = new AbortController()
    pendingPage.current = controller
    setLoadingMore(true)
    setResult({ key, page })
    try {
      const next = await listTracks(selection, page.next_before, controller.signal)
      if (!controller.signal.aborted) {
        setResult({ key, page: { ...next, tracks: [...page.tracks, ...next.tracks] } })
      }
    } catch (error) {
      if (!controller.signal.aborted) setResult({ key, page, error: (error as Error).message })
    } finally {
      if (pendingPage.current === controller) {
        pendingPage.current = null
        setLoadingMore(false)
      }
    }
  }

  return { page: current?.page, error: current?.error, loadingMore, loadMore }
}
