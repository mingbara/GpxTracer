import { CalendarDays, ChartColumn, MapPin, TrendingUp } from "lucide-react"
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

export function DistanceChart({ periods, onMap, cumulative = false }: Drilldown & {
  periods: InsightPeriod[]
  cumulative?: boolean
}) {
  let total = 0
  const values = periods.map(({ distance }) => {
    total += distance
    return cumulative ? total : distance
  })
  const max = Math.max(...values)
  const step = max > 0 ? Math.max(10, 10 ** Math.floor(Math.log10(max / 3))) : 1000
  const tick = Math.ceil(max / (step * 3)) * step || step
  const ticks = [3 * tick, 2 * tick, tick, 0]
  const heights = values.map((value) => value / ticks[0] * 100)
  const Icon = cumulative ? TrendingUp : ChartColumn

  return (
    <Card className="insight-card">
      <div className="panel-heading">
        <span className="section-icon"><Icon /></span>
        <div>
          <h2>{cumulative ? "累積公里數" : "距離趨勢"}</h2>
          <p>{cumulative ? "公里 · 從所選起始日逐段加總" : "公里 · 選擇圖中的期間查看地圖"}</p>
        </div>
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
            {cumulative && (
              <svg className="insight-distance-line" viewBox={`0 0 ${periods.length} 100`}
                preserveAspectRatio="none" aria-hidden="true" focusable="false">
                <polyline vectorEffect="non-scaling-stroke"
                  points={["0,100", ...heights.map((height, index) => `${index + 0.5},${100 - height}`)].join(" ")} />
              </svg>
            )}
            {periods.map(({ range, label, activeDays }, index) => {
              const prefix = cumulative ? "累積 " : ""
              const description = `${displayRange(range)}，${prefix}${formatKilometers(values[index])} 公里，${activeDays} 天有紀錄`
              return (
                <button className="insight-column" key={range.from} type="button"
                  aria-label={`${description}，在地圖上查看`} title={description} disabled={!activeDays}
                  onClick={() => onMap(range)}>
                  {cumulative ? (
                    <span className="insight-line-track" aria-hidden>
                      {activeDays > 0 && <i className="insight-distance-dot" style={{ bottom: `${heights[index]}%` }} />}
                    </span>
                  ) : (
                    <span className="insight-bar-track" aria-hidden>
                      <span className="insight-bar" style={{ height: `${heights[index]}%` }} />
                    </span>
                  )}
                  <span className="insight-column-label" aria-hidden>{label}</span>
                </button>
              )
            })}
          </div>
        </div>
      </div>
      <details className="insight-details">
        <summary>{cumulative ? "查看累積公里明細" : "查看距離明細"}</summary>
        <table>
          <thead><tr><th scope="col">期間</th><th scope="col">{cumulative ? "累積公里" : "公里"}</th><th scope="col">紀錄天數</th></tr></thead>
          <tbody>
            {periods.map(({ range, activeDays }, index) => (
              <tr key={range.from}>
                <th scope="row">{activeDays
                  ? <button className="insight-date-link" type="button" onClick={() => onMap(range)}>{displayRange(range)}</button>
                  : displayRange(range)}</th>
                <td>{formatKilometers(values[index])}</td>
                <td>{formatNumber(activeDays)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </Card>
  )
}

const heatLevels = ["無紀錄", "0 km（有紀錄）", "未滿 5 km", "5 至未滿 20 km", "20 km 以上"]

function heatLevel(distance?: number) {
  if (distance === undefined) return 0
  if (distance === 0) return 1
  if (distance < 5_000) return 2
  return distance < 20_000 ? 3 : 4
}

function calendarDistance(distance: number) {
  return distance > 0 && distance < 10 ? "少於 0.01 km" : `${formatKilometers(distance)} km`
}

export function ActivityCalendar({ range, days, onMap }: Drilldown & { range: DateRange; days: InsightDay[] }) {
  const records = new Map(days.map((record) => [record.day, record]))
  const labelWithYear = range.from.slice(0, 4) !== range.through.slice(0, 4)
  return (
    <Card className="insight-card">
      <div className="insight-calendar-header">
        <div className="panel-heading">
          <span className="section-icon"><CalendarDays /></span>
          <div><h2>活動日曆</h2><p>以每日移動距離顯示公里數</p></div>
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
              <div className="insight-heatmap" aria-hidden>
                {["日", "一", "二", "三", "四", "五", "六"].map((weekday) => <span key={weekday}>{weekday}</span>)}
                {monthDays.map(({ day, record }, index) => (
                  <i key={day} data-level={heatLevel(record?.distance_m)}
                    style={index === 0 ? { gridColumnStart: offset + 1 } : undefined}
                    title={`${displayDay(day)} · ${record ? calendarDistance(record.distance_m) : "無紀錄"}`} />
                ))}
              </div>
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
