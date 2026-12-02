import { useId, useRef, useState } from "react"
import { ArrowRight, CalendarDays, ChevronLeft, ChevronRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { filterKey, UNDATED, type ArchiveFilter, type DateRange } from "@/lib/archive"

const firstDay = "0001-01-01"
const lastDay = "9999-12-31"

function offsetDay(day: string, offset: number) {
  // Use UTC for calendar arithmetic only. The archive still queries in the browser's time zone.
  const date = new Date(`${day}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + offset)
  const year = date.getUTCFullYear()
  if (year >= 1 && year <= 9999) return date.toISOString().slice(0, 10)
}

function recentRange(latest: string, days: number): DateRange {
  return { from: offsetDay(latest, 1 - days) ?? firstDay, through: latest }
}

function offsetRange(range: DateRange, offset: number): DateRange | undefined {
  if (range.from.length !== 10 || range.through.length !== 10 || range.from > range.through) return

  const from = offsetDay(range.from, offset)
  const through = offsetDay(range.through, offset)
  if (from && through) return { from, through }
}

interface ArchiveDateProps {
  latest?: string
  hasUndated?: boolean
  selected?: ArchiveFilter
  onSelect: (filter: ArchiveFilter) => void
}

export function ArchiveDate({ latest, hasUndated, selected, onSelect }: ArchiveDateProps) {
  const [draft, setDraft] = useState<{ scope: string; range: DateRange; invalid?: boolean }>()
  const errorId = useId()
  const throughInput = useRef<HTMLInputElement>(null)
  const initial = selected && selected !== UNDATED ? selected : { from: latest ?? "", through: latest ?? "" }
  const scope = `${filterKey(selected)}:${initial.from}:${initial.through}`
  const currentDraft = draft?.scope === scope ? draft : undefined
  const range = currentDraft?.range ?? initial
  const invalid = currentDraft?.invalid ?? false
  const previousRange = offsetRange(range, -1)
  const nextRange = offsetRange(range, 1)

  function apply(filter: ArchiveFilter) {
    setDraft(undefined)
    onSelect(filter)
  }

  return (
    <Card className="archive-date" role="region" aria-labelledby="archive-date-title">
      <div className="panel-heading">
        <span className="section-icon"><CalendarDays /></span>
        <div><h2 id="archive-date-title">日期範圍</h2><p>包含起訖兩日</p></div>
      </div>
      <form className="archive-fields" onSubmit={(event) => {
        event.preventDefault()
        if (range.from > range.through) {
          setDraft({ range, scope, invalid: true })
          throughInput.current?.focus()
        } else {
          apply(range)
        }
      }}>
        <div className="date-inputs">
          <label>起始日期
            <input type="date" value={range.from} min={firstDay} max={lastDay} required
              onChange={(event) => setDraft({ scope, range: { ...range, from: event.target.value } })} />
          </label>
          <span aria-hidden className="date-separator">至</span>
          <label>結束日期
            <input ref={throughInput} type="date" value={range.through} min={firstDay} max={lastDay} required
              aria-invalid={invalid} aria-describedby={invalid ? errorId : undefined}
              onChange={(event) => setDraft({ scope, range: { ...range, through: event.target.value } })} />
          </label>
        </div>
        <div className="date-actions">
          <Button type="button" variant="outline" size="icon" disabled={!previousRange}
            aria-label="日期範圍往前一天" title="日期範圍往前一天"
            onClick={() => previousRange && apply(previousRange)}>
            <ChevronLeft />
          </Button>
          <Button className="apply-dates" type="submit">顯示軌跡 <ArrowRight /></Button>
          <Button type="button" variant="outline" size="icon" disabled={!nextRange}
            aria-label="日期範圍往後一天" title="日期範圍往後一天"
            onClick={() => nextRange && apply(nextRange)}>
            <ChevronRight />
          </Button>
        </div>
        {invalid && <p id={errorId} className="archive-form-error" role="alert">結束日期須等於或晚於起始日期。</p>}
      </form>
      {(latest || hasUndated) && (
        <div className="date-shortcuts">
          {latest && (
            <div className="date-presets" role="group" aria-label="截至最新紀錄日的日期範圍">
              <span>最近紀錄</span>
              <div className="preset-buttons">
                {[1, 7, 30].map((days) => {
                  const preset = recentRange(latest, days)
                  return (
                    <Button key={days} variant="outline" className="date-preset"
                      aria-pressed={filterKey(preset) === filterKey(selected)} onClick={() => apply(preset)}>
                      {days} 天
                    </Button>
                  )
                })}
              </div>
            </div>
          )}
          {hasUndated && (
            <Button variant="outline" className="undated-filter" aria-pressed={selected === UNDATED}
              onClick={() => apply(UNDATED)}>
              無時間資料
            </Button>
          )}
        </div>
      )}
    </Card>
  )
}
