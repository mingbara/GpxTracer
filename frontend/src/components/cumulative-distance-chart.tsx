import { useMemo, useState, type KeyboardEvent, type PointerEvent } from "react"
import { TrendingUp } from "lucide-react"
import { displayDay } from "@/components/insight-visuals"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import type { DateRange } from "@/lib/archive"
import {
  dailyDistanceTotals, dayAt, dayIndex, distanceTicks, formatKilometers, type InsightDay,
} from "@/lib/insights"

const DETAILS_PAGE_SIZE = 30

interface CumulativeDistanceChartProps {
  range: DateRange
  days: InsightDay[]
  onMap: (range: DateRange) => void
}

export function CumulativeDistanceChart({ range, days, onMap }: CumulativeDistanceChartProps) {
  const [detailLimit, setDetailLimit] = useState(DETAILS_PAGE_SIZE)
  const totals = useMemo(() => dailyDistanceTotals(days), [days])

  return (
    <Card className="insight-card">
      <div className="panel-heading">
        <span className="section-icon"><TrendingUp /></span>
        <div><h2>累積公里數</h2><p>從所選起始日加總 · 移動游標、點觸或用方向鍵查看</p></div>
      </div>
      <CumulativePlot range={range} totals={totals} onMap={onMap} />
      <details className="insight-details">
        <summary>查看每日累積公里明細</summary>
        <table>
          <thead><tr><th scope="col">日期</th><th scope="col">當日公里</th><th scope="col">累積公里</th></tr></thead>
          <tbody>
            {totals.slice(0, detailLimit).map(({ day, distance_m, total }) => (
              <tr key={day}>
                <th scope="row">
                  <button className="insight-date-link" type="button" onClick={() => onMap({ from: day, through: day })}>
                    {displayDay(day)}
                  </button>
                </th>
                <td>{formatKilometers(distance_m)}</td>
                <td>{formatKilometers(total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {detailLimit < totals.length && (
          <Button type="button" variant="outline" className="outline-action mt-3"
            onClick={() => setDetailLimit((limit) => limit + DETAILS_PAGE_SIZE)}>
            顯示更多日期
          </Button>
        )}
      </details>
    </Card>
  )
}

type DailyTotals = ReturnType<typeof dailyDistanceTotals>

function lastRecordOnOrBefore(totals: DailyTotals, index: number) {
  let from = 0
  let through = totals.length
  while (from < through) {
    const middle = Math.floor((from + through) / 2)
    if (totals[middle].index <= index) from = middle + 1
    else through = middle
  }
  return from > 0 ? totals[from - 1] : undefined
}

function CumulativePlot({ range, totals, onMap }: {
  range: DateRange
  totals: DailyTotals
  onMap: (range: DateRange) => void
}) {
  const [hovered, setHovered] = useState<number>()
  const first = dayIndex(range.from)
  const dayCount = dayIndex(range.through) - first + 1
  const ticks = distanceTicks(totals.at(-1)?.total ?? 0)
  const axisMaximum = ticks[0]
  const line = useMemo(() => {
    let y = 100
    const path = ["M0,100"]
    for (const { index, distance_m, total } of totals) {
      if (distance_m <= 0) continue
      const day = index - first
      const nextY = 100 - total / axisMaximum * 100
      // Ease between day centers while keeping every daily value on the line.
      path.push(`H${Math.max(0, day - 0.5)}C${day},${y} ${day},${nextY} ${day + 0.5},${nextY}`)
      y = nextY
    }
    path.push(`H${dayCount}`)
    return path.join(" ")
  }, [axisMaximum, dayCount, first, totals])
  const labels = dayCount === 1 ? [range.from]
    : dayCount < 4 ? [range.from, range.through]
      : [range.from, dayAt(first + Math.floor((dayCount - 1) / 2)), range.through]

  const offset = hovered ?? dayCount - 1
  const index = first + offset
  const day = dayAt(index)
  const carry = lastRecordOnOrBefore(totals, index)
  const record = carry?.index === index ? carry : undefined
  const cumulative = formatKilometers(carry?.total ?? 0)
  const daily = record ? `當日 ${formatKilometers(record.distance_m)} km` : "當日無紀錄"
  const height = (carry?.total ?? 0) / axisMaximum * 100
  const left = `${(offset + 0.5) / dayCount * 100}%`

  function offsetAtPointer(event: PointerEvent<HTMLDivElement>) {
    const { left, width } = event.currentTarget.getBoundingClientRect()
    return clampOffset(Math.floor((event.clientX - left) / width * dayCount))
  }

  function clampOffset(value: number) {
    return Math.max(0, Math.min(dayCount - 1, value))
  }

  function readPointer(event: PointerEvent<HTMLDivElement>) {
    setHovered(offsetAtPointer(event))
  }

  function openMap(offset: number) {
    const date = first + offset
    const match = lastRecordOnOrBefore(totals, date)
    if (match?.index === date) onMap({ from: match.day, through: match.day })
  }

  function readKeyboard(event: KeyboardEvent<HTMLDivElement>) {
    switch (event.key) {
      case "ArrowLeft":
      case "ArrowDown":
        setHovered(clampOffset(offset - 1))
        break
      case "ArrowRight":
      case "ArrowUp":
        setHovered(clampOffset(offset + 1))
        break
      case "Home":
        setHovered(0)
        break
      case "End":
        setHovered(dayCount - 1)
        break
      case "Enter":
        openMap(offset)
        break
      default:
        return
    }
    event.preventDefault()
  }

  return (
    <div className="insight-chart insight-cumulative-chart">
      <div className="insight-axis" aria-hidden>
        {ticks.map((value) => <span key={value}>{formatKilometers(value)}</span>)}
      </div>
      <div>
        <div className="insight-cumulative-plot"
          tabIndex={0} role="slider" aria-label="累積公里數日期"
          aria-valuemin={0} aria-valuemax={dayCount - 1} aria-valuenow={offset}
          aria-valuetext={`${displayDay(day)}，累積 ${cumulative} 公里，${daily}`}
          onPointerEnter={readPointer} onPointerMove={readPointer} onPointerDown={readPointer}
          onPointerLeave={(event) => {
            if (event.pointerType !== "touch" && !event.currentTarget.matches(":focus-visible")) setHovered(undefined)
          }}
          onPointerCancel={() => setHovered(undefined)}
          onPointerUp={(event) => {
            if (event.pointerType === "mouse" && event.button === 0) openMap(offsetAtPointer(event))
          }}
          onFocus={() => setHovered((current) => current ?? dayCount - 1)}
          onBlur={() => setHovered(undefined)}
          onKeyDown={readKeyboard}>
          <div className="insight-guides" aria-hidden>{ticks.map((value) => <i key={value} />)}</div>
          <svg className="insight-distance-line" viewBox={`0 0 ${dayCount} 100`}
            preserveAspectRatio="none" aria-hidden="true" focusable="false">
            <path d={line} vectorEffect="non-scaling-stroke" />
          </svg>
          {hovered !== undefined && (
            <>
              <span className="insight-day-guide" style={{ left }} aria-hidden />
              <span className="insight-day-dot" style={{ left, bottom: `${height}%` }} aria-hidden />
              <div className="insight-day-tooltip"
                style={{ left: `clamp(0px, calc(${left} - var(--tooltip-width) / 2), calc(100% - var(--tooltip-width)))`,
                  top: height < 55 ? 8 : undefined, bottom: height >= 55 ? 8 : undefined }}
                aria-hidden>
                <time dateTime={day}>{displayDay(day)}</time>
                <strong>累積 {cumulative} km</strong>
                <small>{daily}</small>
              </div>
            </>
          )}
        </div>
        <div className="insight-cumulative-dates" aria-hidden>
          {labels.map((day) => <span key={day}>{displayDay(day)}</span>)}
        </div>
      </div>
    </div>
  )
}
