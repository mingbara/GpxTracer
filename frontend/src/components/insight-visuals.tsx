import { CalendarDays, ChartColumn, MapPin } from "lucide-react"
import { Card } from "@/components/ui/card"
import type { DateRange } from "@/lib/archive"
import { dayAt, dayIndex, formatKilometers, monthRanges, type InsightDay, type InsightPeriod } from "@/lib/insights"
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

const heatLevels = ["無紀錄", "1–99 點", "100–999 點", "1,000 點以上"]

function heatLevel(points: number) {
  if (points === 0) return 0
  if (points < 100) return 1
  return points < 1000 ? 2 : 3
}

export function ActivityCalendar({ range, days, onMap }: Drilldown & { range: DateRange; days: InsightDay[] }) {
  const pointsByDay = new Map(days.map(({ day, point_count }) => [day, point_count]))
  const labelWithYear = range.from.slice(0, 4) !== range.through.slice(0, 4)
  return (
    <Card className="insight-card">
      <div className="insight-calendar-header">
        <div className="panel-heading">
          <span className="section-icon"><CalendarDays /></span>
          <div><h2>活動日曆</h2><p>以每日 GPS 點數顯示紀錄密度</p></div>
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
            return { day, points: pointsByDay.get(day) ?? 0 }
          })
          const activeDays = monthDays.filter(({ points }) => points > 0)
          return (
            <section className="insight-month" key={month.from} aria-label={label}>
              <div className="insight-month-title">
                <h3>{label}</h3><small>{activeDays.length} 天</small>
              </div>
              <div className="insight-heatmap" aria-hidden>
                {["日", "一", "二", "三", "四", "五", "六"].map((weekday) => <span key={weekday}>{weekday}</span>)}
                {monthDays.map(({ day, points }, index) => (
                  <i key={day} data-level={heatLevel(points)}
                    style={index === 0 ? { gridColumnStart: offset + 1 } : undefined}
                    title={`${displayDay(day)} · ${formatNumber(points)} 點`} />
                ))}
              </div>
              {activeDays.length > 0 && (
                <details className="insight-month-days">
                  <summary aria-label={`${label}每日紀錄`}>每日紀錄</summary>
                  <ul aria-label={`${label}有紀錄的日期`}>
                    {activeDays.map(({ day, points }) => (
                      <li key={day}>
                        <button className="insight-date-link" type="button" onClick={() => onMap({ from: day, through: day })}>
                          <MapPin aria-hidden /><time dateTime={day}>{day.slice(5).replace("-", "/")}</time>
                          <span>{formatNumber(points)} 點</span>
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
