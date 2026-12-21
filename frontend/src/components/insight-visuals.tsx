import { useRef, useState, type KeyboardEvent } from "react"
import { CalendarDays, ChartColumn, MapPin } from "lucide-react"
import { Card } from "@/components/ui/card"
import type { DateRange } from "@/lib/archive"
import { dayAt, dayIndex, distanceTicks, formatKilometers, monthRanges, type InsightDay, type InsightPeriod } from "@/lib/insights"
import { formatNumber } from "@/lib/tracks"

interface Drilldown {
  onMap: (range: DateRange) => void
}

export function displayDay(day: string) {
  return day.replaceAll("-", "/")
}

export function displayRange({ from, through }: DateRange) {
  return from === through ? displayDay(from) : `${displayDay(from)} 至 ${displayDay(through)}`
}

export function DistanceChart({ periods, onMap }: Drilldown & { periods: InsightPeriod[] }) {
  const ticks = distanceTicks(Math.max(...periods.map(({ distance }) => distance)))

  return (
    <Card className="insight-card">
      <div className="panel-heading">
        <span className="section-icon"><ChartColumn /></span>
        <div><h2>距離趨勢</h2><p>公里 · 選擇圖中的期間查看地圖</p></div>
      </div>
      <div className="insight-chart">
        <div className="insight-axis" aria-hidden>
          {ticks.map((value) => <span key={value}>{formatKilometers(value)}</span>)}
        </div>
        <div className="insight-plot-scroll">
          <div className="insight-plot" style={{
            gridTemplateColumns: `repeat(${periods.length}, minmax(44px, 1fr))`,
            minWidth: periods.length * 44,
          }}>
            <div className="insight-guides" aria-hidden>{ticks.map((value) => <i key={value} />)}</div>
            {periods.map(({ range, label, distance, activeDays }) => {
              const description = `${displayRange(range)}，${formatKilometers(distance)} 公里，${activeDays} 天有紀錄`
              return (
                <button className="insight-column" key={range.from} type="button"
                  aria-label={`${description}，在地圖上查看`} title={description} disabled={!activeDays}
                  onClick={() => onMap(range)}>
                  <span className="insight-bar-track" aria-hidden>
                    <span className="insight-bar" style={{ height: `${distance / ticks[0] * 100}%` }} />
                  </span>
                  <span className="insight-column-label" aria-hidden>{label}</span>
                </button>
              )
            })}
          </div>
        </div>
      </div>
      <details className="insight-details">
        <summary>查看距離明細</summary>
        <table>
          <thead><tr><th scope="col">期間</th><th scope="col">公里</th><th scope="col">紀錄天數</th></tr></thead>
          <tbody>
            {periods.map(({ range, distance, activeDays }) => (
              <tr key={range.from}>
                <th scope="row">{activeDays
                  ? <button className="insight-date-link" type="button" onClick={() => onMap(range)}>{displayRange(range)}</button>
                  : displayRange(range)}</th>
                <td>{formatKilometers(distance)}</td>
                <td>{formatNumber(activeDays)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </Card>
  )
}

const distanceBands = [
  { under: 1_000, label: "未滿 1 km" },
  { under: 20_000, label: "1–<20 km" },
  { under: 50_000, label: "20–<50 km" },
  { under: 100_000, label: "50–<100 km" },
  { under: 200_000, label: "100–<200 km" },
  { under: 500_000, label: "200–<500 km" },
  { under: Infinity, label: "500 km 以上" },
]
const heatLevels = ["無紀錄", "0 km（有紀錄）", ...distanceBands.map(({ label }) => label)]

function heatLevel(distance?: number) {
  if (distance === undefined) return 0
  if (distance === 0) return 1
  return distanceBands.findIndex(({ under }) => distance < under) + 2
}

function calendarDistance(distance: number) {
  return distance > 0 && distance < 10 ? "少於 0.01 km" : `${formatKilometers(distance)} km`
}

interface CalendarCell {
  day: string
  level: number
  distance: string
}

function CalendarHeatmap({ cells, offset, label }: { cells: CalendarCell[]; offset: number; label: string }) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([])
  const [hovered, setHovered] = useState<number>()
  const [focused, setFocused] = useState<number>()
  const activeIndex = hovered ?? focused
  const active = activeIndex === undefined ? undefined : cells[activeIndex]
  const activeGridIndex = offset + (activeIndex ?? 0)
  const activeColumn = (activeGridIndex % 7 + 0.5) / 7 * 100

  function moveFocus(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number
    switch (event.key) {
      case "ArrowLeft":
        next = index - 1
        break
      case "ArrowRight":
        next = index + 1
        break
      case "ArrowUp":
        next = index - 7
        break
      case "ArrowDown":
        next = index + 7
        break
      case "Home":
        next = 0
        break
      case "End":
        next = cells.length - 1
        break
      default:
        return
    }
    event.preventDefault()
    setHovered(undefined)
    buttons.current[Math.max(0, Math.min(cells.length - 1, next))]?.focus()
  }

  return (
    <div className="insight-heatmap" role="group" aria-label={`${label}每日公里數`}
      onPointerLeave={(event) => {
        if (event.pointerType === "touch") return
        setHovered(undefined)
        if (!event.currentTarget.querySelector(":focus-visible")) setFocused(undefined)
      }}
      onPointerCancel={() => setHovered(undefined)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setFocused(undefined)
          setHovered(undefined)
        }
      }}>
      {["日", "一", "二", "三", "四", "五", "六"].map((weekday) => <span key={weekday} aria-hidden>{weekday}</span>)}
      {cells.map(({ day, distance, level }, index) => (
        <button key={day} className="insight-heat-cell" type="button" data-level={level}
          ref={(button) => { buttons.current[index] = button }}
          style={index === 0 ? { gridColumnStart: offset + 1 } : undefined}
          aria-label={`${displayDay(day)}，${distance}`}
          data-active={index === activeIndex}
          tabIndex={(focused ?? 0) === index ? 0 : -1}
          onPointerEnter={() => setHovered(index)}
          onFocus={() => setFocused(index)}
          onClick={(event) => event.currentTarget.focus({ preventScroll: true })}
          onKeyDown={(event) => moveFocus(event, index)} />
      ))}
      {active && (
        <div className="insight-calendar-tooltip" aria-hidden
          style={{
            gridRow: `${Math.floor(activeGridIndex / 7) + 2} / span 1`,
            left: `clamp(0px, calc(${activeColumn}% - var(--tooltip-width) / 2), calc(100% - var(--tooltip-width)))`,
          }}>
          <time dateTime={active.day}>{displayDay(active.day)}</time>
          <strong>{active.distance}</strong>
        </div>
      )}
    </div>
  )
}

export function ActivityCalendar({ range, days, onMap }: Drilldown & { range: DateRange; days: InsightDay[] }) {
  const records = new Map(days.map((record) => [record.day, record]))
  const labelWithYear = range.from.slice(0, 4) !== range.through.slice(0, 4)
  return (
    <Card className="insight-card">
      <div className="insight-calendar-header">
        <div className="panel-heading">
          <span className="section-icon"><CalendarDays /></span>
          <div><h2>活動日曆</h2><p>以每日移動距離著色 · 移到格子或點觸查看</p></div>
        </div>
        <ul className="insight-calendar-legend" aria-label="活動日曆圖例">
          {heatLevels.map((label, index) => <li key={label}><i data-level={index} aria-hidden />{label}</li>)}
        </ul>
      </div>
      <div className="insight-months">
        {monthRanges(range).map((month) => {
          const first = dayIndex(month.from)
          const size = dayIndex(month.through) - first + 1
          const offset = new Date(`${month.from}T00:00:00Z`).getUTCDay()
          const label = `${labelWithYear ? `${month.from.slice(0, 4)} 年 ` : ""}${Number(month.from.slice(5, 7))} 月`
          const monthDays = Array.from({ length: size }, (_, index) => {
            const day = dayAt(first + index)
            return { day, record: records.get(day) }
          })
          const activeDays = monthDays.flatMap(({ record }) => record ? [record] : [])
          return (
            <section className="insight-month" key={month.from} aria-label={label}>
              <div className="insight-month-title">
                <h3>{label}</h3><small>{activeDays.length} 天</small>
              </div>
              <CalendarHeatmap offset={offset} label={label} cells={monthDays.map(({ day, record }) => ({
                day,
                level: heatLevel(record?.distance_m),
                distance: record ? calendarDistance(record.distance_m) : "無紀錄",
              }))} />
              {activeDays.length > 0 && (
                <details className="insight-month-days">
                  <summary aria-label={`${label}每日紀錄`}>每日紀錄</summary>
                  <ul aria-label={`${label}有紀錄的日期`}>
                    {activeDays.map(({ day, distance_m }) => (
                      <li key={day}>
                        <button className="insight-date-link" type="button" onClick={() => onMap({ from: day, through: day })}>
                          <MapPin aria-hidden /><time dateTime={day}>{day.slice(5).replace("-", "/")}</time>
                          <span>{calendarDistance(distance_m)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </section>
          )
        })}
      </div>
    </Card>
  )
}
