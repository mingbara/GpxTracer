import { useId, useState, type ReactNode } from "react"
import { ChevronDown, ListTree } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import type { TimelineDay } from "@/lib/archive"
import { formatNumber } from "@/lib/tracks"

const DATES_PER_PAGE = 45
const weekday = new Intl.DateTimeFormat("en", { weekday: "short", timeZone: "UTC" })

interface ArchiveTimelineProps {
  days?: TimelineDay[]
  selectedDay?: string
  error?: string
  onSelectDay: (day: string) => void
  children?: ReactNode
}

export function ArchiveTimeline({ days, selectedDay, error, onSelectDay, children }: ArchiveTimelineProps) {
  const [limit, setLimit] = useState(DATES_PER_PAGE)
  const detailsId = useId()
  const selectedIndex = selectedDay ? days?.findIndex(({ day }) => day === selectedDay) ?? -1 : -1
  const visibleLimit = Math.max(limit, selectedIndex + 1)

  return (
    <Card className="sidebar-card timeline-card">
      <div className="timeline-heading">
        <div className="panel-heading">
          <span className="section-icon"><ListTree /></span>
          <div>
            <h2>時間軸</h2>
            {days && <p>{formatNumber(days.length)} 天有紀錄</p>}
          </div>
        </div>
        {selectedDay && <a className="section-jump" href="#track-view">回到地圖</a>}
      </div>
      {!days && <p className="timeline-message" role="status">{error ? "目前無法讀取時間軸。" : "正在讀取時間軸…"}</p>}
      {days?.length === 0 && <p className="timeline-message">這段日期範圍沒有 GPS 紀錄。</p>}
      {!!days?.length && (
        <ol className="timeline-days" aria-label="有 GPS 紀錄的日期">
          {days.slice(0, visibleLimit).map(({ day, track_count, point_count }) => {
            const open = selectedDay === day
            return (
              <li key={day} className="timeline-day">
                <button
                  type="button"
                  className="timeline-day-trigger"
                  aria-expanded={open}
                  aria-controls={open ? detailsId : undefined}
                  onClick={() => onSelectDay(day)}
                >
                  <span className="timeline-dot" aria-hidden />
                  <span className="timeline-day-caption">
                    <time dateTime={day}>
                      {day.replaceAll("-", "/")}{" "}
                      <span lang="en">{weekday.format(new Date(`${day}T00:00:00Z`))}</span>
                    </time>
                    <small>{formatNumber(track_count)} 筆軌跡 · {formatNumber(point_count)} 個 GPS 點</small>
                  </span>
                  <ChevronDown size={16} aria-hidden />
                </button>
                {open && <div className="timeline-day-details" id={detailsId}>{children}</div>}
              </li>
            )
          })}
        </ol>
      )}
      {days && days.length > visibleLimit && (
        <Button variant="outline" className="archive-more" onClick={() => setLimit(visibleLimit + DATES_PER_PAGE)}>
          顯示更多日期
        </Button>
      )}
    </Card>
  )
}
