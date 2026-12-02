import { useState } from "react"
import { CalendarDays } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { filterKey, UNDATED, type ArchiveFilter, type DateRange } from "@/lib/archive"

interface ArchiveDateProps {
  latest?: string
  hasUndated?: boolean
  selected?: ArchiveFilter
  onSelect: (filter: ArchiveFilter) => void
}

export function ArchiveDate({ latest, hasUndated, selected, onSelect }: ArchiveDateProps) {
  const initial = selected && selected !== UNDATED ? selected : { from: latest ?? "", through: latest ?? "" }
  return (
    <Card className="sidebar-card archive-date">
      <div className="panel-heading">
        <span className="section-icon"><CalendarDays /></span>
        <div><h2>日期範圍</h2><p>顯示起訖日期內的所有軌跡</p></div>
      </div>
      <DateFields key={`${filterKey(selected)}:${initial.from}:${initial.through}`} initial={initial} onSelect={onSelect} />
      {hasUndated && (
        <Button variant="outline" size="sm" className="undated-filter" aria-pressed={selected === UNDATED}
          onClick={() => onSelect(UNDATED)}>
          無時間資料
        </Button>
      )}
    </Card>
  )
}

function DateFields({ initial, onSelect }: { initial: DateRange; onSelect: (range: DateRange) => void }) {
  const [from, setFrom] = useState(initial.from)
  const [through, setThrough] = useState(initial.through)
  const [error, setError] = useState("")

  return (
    <form className="archive-fields" onSubmit={(event) => {
      event.preventDefault()
      if (from > through) {
        setError("結束日期須等於或晚於起始日期。")
      } else {
        setError("")
        onSelect({ from, through })
      }
    }}>
      <label>起始日期
        <input type="date" value={from} min="0001-01-01" max="9999-12-31" required
          onChange={(event) => { setFrom(event.target.value); setError("") }} />
      </label>
      <label>結束日期
        <input type="date" value={through} min="0001-01-01" max="9999-12-31" required
          onChange={(event) => { setThrough(event.target.value); setError("") }} />
      </label>
      {error && <p className="archive-form-error" role="alert">{error}</p>}
      <Button type="submit">顯示軌跡</Button>
    </form>
  )
}
