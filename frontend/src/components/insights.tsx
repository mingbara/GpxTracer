import { useEffect, useMemo, useState } from "react"
import { Activity, CalendarDays, ChartNoAxesCombined, CircleAlert, Flame, MapPin, Route, Upload } from "lucide-react"
import { ArchiveDate } from "@/components/archive-date"
import { ActivityCalendar, DistanceChart, displayRange } from "@/components/insight-visuals"
import { CumulativeDistanceChart } from "@/components/cumulative-distance-chart"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { getInsights, type ArchiveCalendar } from "@/lib/api"
import { filterKey, UNDATED, type DateRange } from "@/lib/archive"
import { dayIndex, formatKilometers, insightPeriods, insightSummary, yearRange, type InsightDay } from "@/lib/insights"
import { formatNumber } from "@/lib/tracks"

export type InsightSelection =
  | { kind: "year"; year: string }
  | { kind: "all" }
  | { kind: "custom"; range: DateRange }

interface InsightsProps {
  calendar?: ArchiveCalendar
  calendarError: string
  revision: number
  selection?: InsightSelection
  onSelect: (selection: InsightSelection) => void
  onMap: (range: DateRange) => void
  onImport: () => void
  onRetryCalendar: () => void
  uploading: boolean
}

export default function Insights({
  calendar, calendarError, revision, selection, onSelect, onMap, onImport, onRetryCalendar, uploading,
}: InsightsProps) {
  const [result, setResult] = useState<{ key: string; days?: InsightDay[]; error?: string }>()
  const [retry, setRetry] = useState(0)
  const latest = calendar?.days[0]
  const earliest = calendar?.days.at(-1)
  const years = useMemo(() => [...new Set(calendar?.days.map((day) => day.slice(0, 4)))], [calendar])
  const year = selection?.kind === "year" ? selection.year : years[0]
  const mode = selection?.kind ?? "year"
  const range = useMemo(() => {
    if (selection?.kind === "custom") return selection.range
    if (selection?.kind === "all" && earliest && latest) return { from: earliest, through: latest }
    return year ? yearRange(year) : undefined
  }, [selection, earliest, latest, year])
  const key = `${filterKey(range)}:${revision}:${retry}`
  const current = result?.key === key ? result : undefined
  const days = current?.days
  const loading = (!calendar && !calendarError) || (!!latest && !current)
  const error = calendarError || (latest ? current?.error : undefined)

  useEffect(() => {
    if (!range || !latest) return
    const controller = new AbortController()
    getInsights(range, controller.signal).then((value) => {
      if (!controller.signal.aborted) setResult({ key, days: value })
    }).catch((error: Error) => {
      if (!controller.signal.aborted) setResult({ key, error: error.message })
    })
    return () => controller.abort()
  }, [key, range, latest])

  return (
    <>
      <div className="page-heading insight-heading">
        <div><h1>軌跡洞察</h1><p>回顧移動距離、活動日期和連續紀錄。</p></div>
        {latest && range && (
          <label className="insight-period-picker">
            統計期間
            <select value={mode === "year" ? year : mode} onChange={(event) => {
              const value = event.target.value
              if (value === "all") onSelect({ kind: "all" })
              else if (value === "custom") onSelect({ kind: "custom", range })
              else onSelect({ kind: "year", year: value })
            }}>
              {year && !years.includes(year) && <option value={year}>{Number(year)} 年</option>}
              {years.map((value) => <option key={value} value={value}>{Number(value)} 年</option>)}
              <option value="all">全部日期</option>
              <option value="custom">自訂日期</option>
            </select>
          </label>
        )}
      </div>

      {latest && range && mode === "custom" && (
        <ArchiveDate latest={latest} selected={range} onSelect={(value) => {
          if (value !== UNDATED) onSelect({ kind: "custom", range: value })
        }} />
      )}
      {latest && range && mode !== "custom" && <p className="insight-range">{displayRange(range)}</p>}

      {error ? (
        <div className="notice error">
          <div className="notice-text" role="alert"><CircleAlert /><span>{error}</span></div>
          <Button variant="outline" onClick={calendarError ? onRetryCalendar : () => setRetry((value) => value + 1)}>重試</Button>
        </div>
      ) : loading ? (
        <Card className="insight-card insight-empty"><p role="status">正在讀取洞察…</p></Card>
      ) : !latest ? (
        <Card className="insight-card insight-empty">
          <span className="section-icon"><ChartNoAxesCombined /></span>
          <h2>還沒有可分析的日期紀錄</h2>
          <p>匯入含時間戳記的 GPX，便可查看距離和活動日曆。</p>
          <Button type="button" onClick={onImport} disabled={uploading}><Upload /> 匯入 GPX</Button>
        </Card>
      ) : days?.length && range ? (
        <InsightReport range={range} days={days} onMap={onMap} />
      ) : (
        <Card className="insight-card insight-empty">
          <span className="section-icon"><CalendarDays /></span>
          <h2>這段期間沒有紀錄</h2>
          <Button variant="outline" onClick={() => onSelect({ kind: "all" })}>查看全部日期</Button>
        </Card>
      )}
    </>
  )
}

function InsightReport({ range, days, onMap }: { range: DateRange; days: InsightDay[]; onMap: (range: DateRange) => void }) {
  const { distance, points, longest, furthest } = insightSummary(days)
  const periods = insightPeriods(range, days)
  const metrics = [
    { label: "移動距離", icon: Route, value: formatKilometers(distance), unit: "km" },
    { label: "有紀錄天數", icon: CalendarDays, value: formatNumber(days.length), unit: "天" },
    { label: "GPS 點數", icon: MapPin, value: formatNumber(points), unit: "點" },
    { label: "最長連續紀錄", icon: Flame, value: formatNumber(longest.count), unit: "天" },
  ]

  return (
    <div className="insight-report">
      <dl className="insight-metrics" aria-label="統計摘要">
        {metrics.map(({ label, icon: Icon, value, unit }) => (
          <div className="insight-metric" key={label}>
            <dt><span className="section-icon"><Icon /></span>{label}</dt>
            <dd>{value} <small>{unit}</small></dd>
          </div>
        ))}
      </dl>
      <div className="insight-overview">
        <DistanceChart periods={periods} onMap={onMap} />
        <Card className="insight-card">
          <div className="panel-heading">
            <span className="section-icon"><Activity /></span>
            <div><h2>紀錄亮點</h2></div>
          </div>
          <ul className="insight-highlights">
            <li>
              <strong>最長連續紀錄</strong>
              <button className="insight-date-link" type="button" onClick={() => onMap(longest)}>
                <MapPin aria-hidden />{displayRange(longest)}
              </button>
              <span>{formatNumber(longest.count)} 天都有 GPS 紀錄</span>
            </li>
            {furthest && (
              <li>
                <strong>單日最遠</strong>
                <button className="insight-date-link" type="button" onClick={() => onMap({ from: furthest.day, through: furthest.day })}>
                  <MapPin aria-hidden />{furthest.day.replaceAll("-", "/")}
                </button>
                <span>{formatKilometers(furthest.distance_m)} km</span>
              </li>
            )}
          </ul>
          <p className="insight-method">距離按有時間的連續點計算，跨日路段計入抵達日期。</p>
        </Card>
      </div>
      <CumulativeDistanceChart range={range} days={days} onMap={onMap} />
      {dayIndex(range.through) - dayIndex(range.from) < 366 && (
        <ActivityCalendar range={range} days={days} onMap={onMap} />
      )}
    </div>
  )
}
