import { ChevronRight, Route } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { TrackSummary } from "@/lib/tracks"

interface TrackListProps {
  tracks: TrackSummary[]
  selectedId?: string
  onSelect: (track: TrackSummary) => void
  onMore?: () => void
  loadingMore: boolean
}

export function TrackList({ tracks, selectedId, onSelect, onMore, loadingMore }: TrackListProps) {
  return (
    <>
      <div className="track-list">
        {tracks.map((item) => (
          <button
            key={item.id}
            type="button"
            className="track-item"
            aria-pressed={selectedId === item.id}
            onClick={() => onSelect(item)}
          >
            <span className="track-item-icon"><Route size={19} /></span>
            <span className="track-item-label">
              <strong>{item.name}</strong>
              <small>{item.file_name}</small>
            </span>
            <ChevronRight className="track-chevron" size={16} aria-hidden />
          </button>
        ))}
      </div>
      {onMore && (
        <Button variant="outline" className="archive-more" disabled={loadingMore} onClick={onMore}>
          {loadingMore ? "讀取中…" : "載入更多軌跡"}
        </Button>
      )}
    </>
  )
}
