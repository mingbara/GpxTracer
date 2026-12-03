import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react"
import { DomEvent, latLngBounds } from "leaflet"
import { CircleMarker, useMap } from "react-leaflet"
import { ChevronDown, ChevronUp, LocateFixed, Pause, Play } from "lucide-react"
import { Button } from "@/components/ui/button"
import { getInsights, getReplayDay } from "@/lib/api"
import { rangeBounds } from "@/lib/archive"
import { formatKilometers } from "@/lib/insights"
import { replayFrames, replayPosition, skipReplayGap, snapReplayTime, type ReplayDay, type ReplaySelection } from "@/lib/replay"
import { formatNumber, formatTime } from "@/lib/tracks"

const DAY_CACHE_SIZE = 3
const stamps = new Intl.DateTimeFormat("en", { weekday: "short", month: "numeric", day: "numeric", timeZone: "UTC" })

function mapPadding(height: number, panelHeight: number) {
  return {
    paddingTopLeft: [28, 28] as [number, number],
    paddingBottomRight: [28, Math.max(24, Math.min(panelHeight + 30, height - 65))] as [number, number],
  }
}

export default function MapReplay({ selection, origin, focusedDay }: {
  selection: ReplaySelection
  origin: number
  focusedDay?: string
}) {
  const map = useMap()
  const panel = useRef<HTMLDivElement>(null)
  const panelHeight = useRef(140)
  const cursor = useRef<number | undefined>(undefined)
  const cache = useRef(new Map<string, ReplayDay>())
  const detailsId = useId()
  const { range } = selection
  const days = useMemo(() => [...selection.days].reverse(), [selection.days])
  const totalPoints = useMemo(() => days.reduce((sum, item) => sum + item.point_count, 0), [days])
  const [open, setOpen] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [follow, setFollow] = useState(true)
  const [speed, setSpeed] = useState(2)
  const [dayIndex, setDayIndex] = useState(() => Math.max(0, days.findIndex(({ day }) => day === focusedDay)))
  const [at, setAt] = useState<number>()
  const [distance, setDistance] = useState<number>()
  const [loaded, setLoaded] = useState<{ day: string; data?: ReplayDay; error?: string }>()
  const [retry, setRetry] = useState(0)
  const day = days[dayIndex].day
  const active = loaded?.day === day ? loaded : undefined
  const { start, end } = useMemo(() => rangeBounds({ from: day, through: day }), [day])
  const maxSeconds = Math.ceil((end.getTime() - start.getTime()) / 1000) - 1
  const frames = useMemo(() => active?.data ? replayFrames(active.data, origin) : [], [active?.data, origin])
  const time = at ?? frames[0]?.time ?? start.getTime()
  const position = open ? replayPosition(frames, time) : undefined
  const density = active?.data?.density
  const densityCells = useMemo(() => {
    const maximum = Math.max(1, ...(density ?? []))
    return density?.map((count, index) => (
      <i key={index} style={{ opacity: count ? 0.32 + 0.68 * Math.sqrt(count / maximum) : 0 }} />
    ))
  }, [density])

  const updateTime = useCallback((next?: number) => {
    cursor.current = next
    setAt(next)
  }, [])

  const changeDay = useCallback((index: number, keepPlaying = false) => {
    setDayIndex(index)
    setPlaying(keepPlaying)
    updateTime(undefined)
  }, [updateTime])

  const datePicker = useMemo(() => {
    if (days.length <= 1) return null
    if (days.length > 7) {
      return (
        <select className="replay-day-picker" value={dayIndex} aria-label="回放日期"
          onChange={(event) => changeDay(Number(event.target.value))}>
          {days.map(({ day: date }, index) => <option key={date} value={index}>{date.replaceAll("-", "/")}</option>)}
        </select>
      )
    }
    return (
      <div className="replay-days" role="group" aria-label="回放日期">
        {days.map(({ day: date }, index) => (
          <Button key={date} variant="ghost" type="button" aria-pressed={index === dayIndex}
            aria-label={date.replaceAll("-", "/")} onClick={() => changeDay(index)}>
            {stamps.format(new Date(`${date}T00:00:00Z`))}
          </Button>
        ))}
      </div>
    )
  }, [days, dayIndex, changeDay])

  useEffect(() => {
    const element = panel.current
    if (!element) return
    DomEvent.disableClickPropagation(element)
    DomEvent.disableScrollPropagation(element)
    const observer = new ResizeObserver(() => { panelHeight.current = element.offsetHeight })
    observer.observe(element)
    const stopFollowing = () => setFollow(false)
    map.on("dragstart", stopFollowing)
    return () => {
      observer.disconnect()
      map.off("dragstart", stopFollowing)
    }
  }, [map])

  useEffect(() => {
    if (!open || distance !== undefined) return
    const controller = new AbortController()
    getInsights(range, controller.signal).then((rows) => {
      if (!controller.signal.aborted) setDistance(rows.reduce((sum, item) => sum + item.distance_m, 0))
    }).catch(() => {})
    return () => controller.abort()
  }, [open, range, distance])

  useEffect(() => {
    if (!open) return
    const cached = cache.current.get(day)
    if (cached) {
      setLoaded({ day, data: cached })
      return
    }
    const controller = new AbortController()
    getReplayDay(day, controller.signal).then((data) => {
      if (controller.signal.aborted) return
      if (cache.current.size >= DAY_CACHE_SIZE) {
        const oldest = cache.current.keys().next().value
        if (oldest) cache.current.delete(oldest)
      }
      cache.current.set(day, data)
      if (!data.runs.length) setPlaying(false)
      setLoaded({ day, data })
    }).catch((error: Error) => {
      if (!controller.signal.aborted) {
        setPlaying(false)
        setLoaded({ day, error: error.message })
      }
    })
    return () => controller.abort()
  }, [open, day, retry])

  useEffect(() => {
    if (!open || !frames.length || !follow) return
    map.fitBounds(latLngBounds(frames.map(({ position }) => position)), {
      ...mapPadding(map.getSize().y, panelHeight.current), maxZoom: 16, animate: false,
    })
  }, [map, open, frames, follow])

  const latitude = position?.[0]
  const longitude = position?.[1]
  useEffect(() => {
    if (!follow || latitude === undefined || longitude === undefined) return
    map.panInside([latitude, longitude], {
      ...mapPadding(map.getSize().y, panelHeight.current), animate: false,
    })
  }, [map, follow, latitude, longitude])

  useEffect(() => {
    const first = frames[0]?.time
    const last = frames.at(-1)?.time
    if (!playing || first === undefined || last === undefined) return
    const endTime = last
    let frame = 0
    let previous = performance.now()
    let playhead = cursor.current ?? first

    function tick(now: number) {
      // 1× advances one recorded minute per wall-clock second.
      playhead = skipReplayGap(frames, playhead + Math.min(now - previous, 100) * 60 * speed)
      previous = now
      if (playhead >= endTime) {
        if (dayIndex + 1 < days.length) changeDay(dayIndex + 1, true)
        else {
          updateTime(endTime)
          setPlaying(false)
        }
        return
      }
      updateTime(Math.round(playhead))
      frame = requestAnimationFrame(tick)
    }

    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing, frames, speed, dayIndex, days.length, changeDay, updateTime])

  function toggleOpen() {
    if (open) setPlaying(false)
    setOpen(!open)
  }

  function togglePlay() {
    if (!frames.length) return
    if (!playing && time >= frames[frames.length - 1].time) updateTime(frames[0].time)
    setPlaying(!playing)
  }

  return (
    <>
      {position && (
        <CircleMarker center={position} radius={8} pathOptions={{
          color: "#fffef9", weight: 3, fillColor: "#bc6c25", fillOpacity: 1, interactive: false,
        }} />
      )}
      <div ref={panel} className="map-replay" data-open={open} onKeyDown={(event) => event.stopPropagation()}>
        <Button type="button" variant="outline" className="replay-toggle" aria-expanded={open}
          aria-controls={open ? detailsId : undefined} onClick={toggleOpen}>
          <Play aria-hidden />
          <span>軌跡回放</span>
          <small>{formatNumber(totalPoints)} 點{distance === undefined ? "" : ` · ${formatKilometers(distance)} km`}</small>
          {open ? <ChevronDown aria-hidden /> : <ChevronUp aria-hidden />}
        </Button>

        {open && (
          <section id={detailsId} className="replay-panel" aria-label="軌跡回放控制">
            <div className="replay-toolbar">
              <div className="replay-date">
                <time dateTime={day}>{day.replaceAll("-", "/")}</time>
                {days.length > 1 && <small>第 {dayIndex + 1} / {days.length} 個紀錄日</small>}
              </div>
              <output className="replay-clock" aria-live="off">{formatTime(time)}</output>
              <div className="replay-actions">
                <Button type="button" size="icon" variant="outline" disabled={!frames.length}
                  aria-label={playing ? "暫停回放" : "播放軌跡"} onClick={togglePlay}>
                  {playing ? <Pause /> : <Play />}
                </Button>
                <Button type="button" size="icon" variant="outline" aria-label="跟隨回放位置" title="跟隨回放位置"
                  aria-pressed={follow} onClick={() => setFollow(!follow)}><LocateFixed /></Button>
                <select value={speed} aria-label="回放速度" onChange={(event) => setSpeed(Number(event.target.value))}>
                  {[1, 2, 5, 10].map((value) => <option key={value} value={value}>{value}×</option>)}
                </select>
              </div>
            </div>

            {datePicker}

            <div className="replay-scrubber">
              <div className="replay-density" aria-hidden>
                {densityCells}
              </div>
              <input type="range" min={0} max={maxSeconds} step={1}
                value={Math.floor((time - start.getTime()) / 1000)}
                disabled={!frames.length} aria-label="回放時間"
                aria-valuetext={`${day.replaceAll("-", "/")} ${formatTime(time)}`}
                onChange={(event) => {
                  setPlaying(false)
                  updateTime(start.getTime() + Number(event.target.value) * 1000)
                }}
                onPointerUp={(event) => {
                  const width = event.currentTarget.getBoundingClientRect().width
                  const recordedTime = cursor.current ?? time
                  updateTime(snapReplayTime(frames, recordedTime, maxSeconds * 5000 / width))
                }} />
            </div>

            {!active ? <p className="replay-feedback" role="status">正在載入回放…</p>
              : active.error ? (
                <div className="replay-feedback">
                  <span role="alert">{active.error}</span>
                  <Button type="button" variant="ghost" onClick={() => { setLoaded(undefined); setRetry((value) => value + 1) }}>重試</Button>
                </div>
              ) : !frames.length ? <p className="replay-feedback">當日沒有可回放的點位。</p>
                : !position ? <p className="replay-feedback">這個時段沒有 GPS 紀錄。</p>
                  : active.data?.sampled && <p className="replay-feedback">密集軌跡以抽樣點回放。</p>}
          </section>
        )}
      </div>
    </>
  )
}
