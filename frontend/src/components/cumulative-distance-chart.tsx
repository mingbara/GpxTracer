import { useMemo, useState } from "react"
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
  const first = dayIndex(range.from)
  const dayCount = dayIndex(range.through) - first + 1
  const totals = useMemo(() => dailyDistanceTotals(days), [days])
  const ticks = distanceTicks(totals.at(-1)?.total ?? 0)
  const axisMaximum = ticks[0]
  const line = useMemo(() => {
    const steps = totals.filter(({ distance_m }) => distance_m > 0).map(({ index, total }) => {
      const height = total / axisMaximum * 100
      return `H${index - first}V${100 - height}`
    })
    return ["M0,100", ...steps, `H${dayCount}`].join(" ")
  }, [axisMaximum, dayCount, first, totals])
  const labels = dayCount === 1 ? [range.from]
    : dayCount < 4 ? [range.from, range.through]
      : [range.from, dayAt(first + Math.floor((dayCount - 1) / 2)), range.through]

  return (
    <Card className="insight-card">
      <div className="panel-heading">
        <span className="section-icon"><TrendingUp /></span>
        <div><h2>累積公里數</h2><p>從所選起始日逐日加總</p></div>
      </div>
      <div className="insight-chart">
        <div className="insight-axis" aria-hidden>
          {ticks.map((value) => <span key={value}>{formatKilometers(value)}</span>)}
        </div>
        <div>
          <div className="insight-cumulative-plot">
            <div className="insight-guides" aria-hidden>{ticks.map((value) => <i key={value} />)}</div>
            <svg className="insight-distance-line" viewBox={`0 0 ${dayCount} 100`}
              preserveAspectRatio="none" aria-hidden="true" focusable="false">
              <path d={line} vectorEffect="non-scaling-stroke" />
            </svg>
          </div>
          <div className="insight-cumulative-dates" aria-hidden>
            {labels.map((day) => <span key={day}>{displayDay(day)}</span>)}
          </div>
        </div>
      </div>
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
