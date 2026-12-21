import { useEffect, useState } from "react"
import { getDayJourney, getStopAddresses } from "./api"
import type { DayJourney } from "./archive"

const LOOKUP_BATCH_SIZE = 128
const MAX_POLLS = 10
const POLL_INTERVAL = 2_000

export function useDayJourney(day: string | undefined, revision: number, placesRevision: number) {
  const [retry, setRetry] = useState(0)
  const [result, setResult] = useState<{ key: string; journey?: DayJourney; error?: string }>()
  const key = `${day}:${revision}:${retry}`

  useEffect(() => {
    if (!day) return
    const controller = new AbortController()
    const { signal } = controller
    let timer: number | undefined

    async function loadAddresses(journey: DayJourney, pending: number[], retries: number) {
      const entries = journey.entries
      const remaining: number[] = []
      const addresses = new Map<number, string>()
      for (let offset = 0; offset < pending.length; offset += LOOKUP_BATCH_SIZE) {
        const batch = pending.slice(offset, offset + LOOKUP_BATCH_SIZE)
        const responses = await getStopAddresses(batch.map((index) => entries[index].position), signal)
        if (signal.aborted) return
        for (const [offset, response] of responses.entries()) {
          const index = batch[offset]
          if (response.label) addresses.set(index, response.label)
          if (response.pending) remaining.push(index)
        }
      }

      const updated = addresses.size ? {
        ...journey,
        entries: entries.map((entry, index) => {
          const address = addresses.get(index)
          return address ? { ...entry, address } : entry
        }),
      } : journey
      if (updated !== journey) setResult({ key, journey: updated })
      if (remaining.length && retries > 0) {
        timer = window.setTimeout(() => requestAddresses(updated, remaining, retries - 1), POLL_INTERVAL)
      }
    }

    function requestAddresses(journey: DayJourney, pending: number[], retries: number) {
      // Address lookups are supplemental. The day stays available when Photon is offline.
      void loadAddresses(journey, pending, retries).catch(() => {})
    }

    getDayJourney(day, signal).then((journey) => {
      if (signal.aborted) return
      setResult({ key, journey })
      const pending = journey.entries.flatMap((entry, index) => entry.kind === "stay" && !entry.place ? [index] : [])
      if (pending.length) requestAddresses(journey, pending, MAX_POLLS)
    }).catch((error: Error) => {
      if (!signal.aborted) setResult({ key, error: error.message })
    })
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [day, key, placesRevision])

  return { key, current: result?.key === key ? result : undefined, retry: () => setRetry((value) => value + 1) }
}
