import { ChartColumn } from "lucide-react"
import { Card } from "@/components/ui/card"
import type { DateRange } from "@/lib/archive"
import { formatKilometers, type InsightPeriod } from "@/lib/insights"
import { formatNumber } from "@/lib/tracks"

interface Drilldown {
  onMap: (range: DateRange) => void
}

function displayDay(day: string) {
  return day.replaceAll("-", "/")
}

export function displayRange({ from, through }: DateRange) {
  return from === through ? displayDay(from) : `${displayDay(from)} 至 ${displayDay(through)}`
}

export function DistanceChart({ periods, onMap }: Drilldown & { periods: InsightPeriod[] }) {
  const max = Math.max(...periods.map((period) => period.distance))
  const step = max > 0 ? Math.max(10, 10 ** Math.floor(Math.log10(max / 3))) : 1000
  const tick = Math.ceil(max / (step * 3)) * step || step
  const ticks = [3 * tick, 2 * tick, tick, 0]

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
          <div className="insight-plot" style={{ gridTemplateColumns: `repeat(${periods.length}, minmax(44px, 1fr))` }}>
            <div className="insight-guides" aria-hidden>{ticks.map((value) => <i key={value} />)}</div>
            {periods.map(({ range, label, distance, activeDays }) => {
              const description = `${displayRange(range)}，${formatKilometers(distance)} 公里，${activeDays} 天有紀錄`
              return (
                <button className="insight-column" key={range.from} type="button"
                  aria-label={`${description}，在地圖上查看`} title={description} disabled={!activeDays}
                  onClick={() => onMap(range)}>
                  <span className="insight-bar-track" aria-hidden>
                    <span className="insight-bar" style={{ height: `${distance / (tick * 3) * 100}%` }} />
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
