import { useEffect, useState } from "react"
import { CalendarClock, ChevronLeft, ChevronRight, CircleDot, MapPin, Route } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { getDayJourney } from "@/lib/api"
import type { DayJourney as Journey, JourneyEntry } from "@/lib/archive"
import { formatKilometers } from "@/lib/insights"
import { formatDuration, formatElapsedSeconds, formatNumber } from "@/lib/tracks"

const clock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
const ENTRIES_PER_PAGE = 25

interface DayJourneyProps {
  day: string
  revision: number
  previousDay?: string
  nextDay?: string
  onDayChange: (day: string) => void
}

export function DayJourney({ day, revision, previousDay, nextDay, onDayChange }: DayJourneyProps) {
  const [result, setResult] = useState<{ key: string; journey?: Journey; error?: string }>()
  const [retry, setRetry] = useState(0)
  const key = `${day}:${revision}:${retry}`
  const current = result?.key === key ? result : undefined

  useEffect(() => {
    const controller = new AbortController()
    getDayJourney(day, controller.signal).then((journey) => {
      if (!controller.signal.aborted) setResult({ key, journey })
    }).catch((error: Error) => {
      if (!controller.signal.aborted) setResult({ key, error: error.message })
    })
    return () => controller.abort()
  }, [day, key])

  return (
    <section id="day-journey" aria-labelledby="journey-heading" tabIndex={-1}>
      <Card className="sidebar-card journey-card">
        <div className="journey-header">
          <div className="panel-heading">
            <span className="section-icon"><CalendarClock /></span>
            <div>
              <h2 id="journey-heading">當日行程</h2>
              <p><time dateTime={day}>{day.replaceAll("-", "/")}</time></p>
            </div>
          </div>
          {(previousDay || nextDay) && (
            <div className="journey-nav" role="group" aria-label="切換紀錄日">
              <Button type="button" variant="outline" size="icon" aria-label="上一個紀錄日" title="上一個紀錄日"
                disabled={!previousDay} onClick={() => previousDay && onDayChange(previousDay)}>
                <ChevronLeft />
              </Button>
              <Button type="button" variant="outline" size="icon" aria-label="下一個紀錄日" title="下一個紀錄日"
                disabled={!nextDay} onClick={() => nextDay && onDayChange(nextDay)}>
                <ChevronRight />
              </Button>
            </div>
          )}
        </div>
        {!current ? (
          <p className="journey-note" role="status">正在整理當日行程…</p>
        ) : current.error ? (
          <>
            <p className="journey-note error-text" role="alert">{current.error}</p>
            <Button type="button" variant="outline" className="outline-action" onClick={() => setRetry((value) => value + 1)}>重試</Button>
          </>
        ) : current.journey?.entries.length ? (
          <JourneyDetails key={key} journey={current.journey} />
        ) : (
          <p className="journey-note">這一天沒有含時間的 GPS 紀錄。</p>
        )}
      </Card>
    </section>
  )
}

function JourneyDetails({ journey }: { journey: Journey }) {
  const [limit, setLimit] = useState(ENTRIES_PER_PAGE)
  return (
    <>
      <dl className="journey-summary">
        <div><dt>推估停留</dt><dd>{formatNumber(journey.stay_count)} 次</dd></div>
        <div><dt>移動距離</dt><dd>{formatKilometers(journey.distance_m)} km</dd></div>
        <div><dt>移動時間</dt><dd>{formatElapsedSeconds(journey.moving_seconds)}</dd></div>
      </dl>
      <ol className="journey-entries" aria-label="依時間排列的行程">
        {journey.entries.slice(0, limit).map((entry, index) => <JourneyRow key={index} entry={entry} />)}
      </ol>
      {journey.entries.length > limit && (
        <Button type="button" variant="outline" className="outline-action"
          onClick={() => setLimit((value) => value + ENTRIES_PER_PAGE)}>
          顯示更多行程
        </Button>
      )}
    </>
  )
}

function JourneyRow({ entry }: { entry: JourneyEntry }) {
  const { kind, started_at, ended_at, point_count, distance_m } = entry
  const moving = kind === "move"
  const Icon = moving ? Route : kind === "stay" ? MapPin : CircleDot
  const title = moving ? `移動 · ${formatKilometers(distance_m)} km` : <span lang="en">Unknown Location</span>
  const label = kind === "stay" ? "停留" : kind === "observation" ? "點位紀錄" : ""

  return (
    <li className="journey-entry" data-kind={kind}>
      <time dateTime={started_at}>{clock.format(new Date(started_at))}</time>
      <span className="journey-marker" aria-hidden><Icon /></span>
      <div className="journey-entry-body">
        <div className="journey-entry-heading">
          <strong>{title}</strong>
          {started_at !== ended_at && <span>{formatDuration(started_at, ended_at)}</span>}
        </div>
        <small>{label && `${label} · `}{formatNumber(point_count)} 個 GPS 點</small>
      </div>
    </li>
  )
}
