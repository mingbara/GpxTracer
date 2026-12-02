import { useEffect, useState } from "react"
import { ArrowDownToLine, ArrowUpFromLine, FileClock, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { listHistory } from "@/lib/api"
import { formatDate, formatFileSize, formatTime, type HistoryEvent } from "@/lib/tracks"

export function History({ onTrack }: { onTrack: (id: string) => void }) {
  const [events, setEvents] = useState<HistoryEvent[]>([])
  const [before, setBefore] = useState<number | null>(null)
  const [nextBefore, setNextBefore] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    const controller = new AbortController()

    listHistory(before, controller.signal).then(({ events, next_before }) => {
      if (controller.signal.aborted) return
      setEvents((previous) => before === null ? events : [...previous, ...events])
      setNextBefore(next_before)
    }).catch((error: Error) => {
      if (!controller.signal.aborted) setError(error.message)
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false)
    })

    return () => controller.abort()
  }, [before, retry])

  const refresh = () => {
    setLoading(true)
    setError("")
    setBefore(null)
    setRetry((value) => value + 1)
  }

  return (
    <>
      <div className="page-heading">
        <div><h1>匯入與匯出紀錄</h1><p>按時間查看 GPX 檔案的操作結果。</p></div>
        <Button variant="outline" className="outline-action" onClick={refresh} disabled={loading}>
          <RefreshCw /> 重新整理
        </Button>
      </div>

      <Card className="history-card">
        {error && <p role="alert" className="history-message error-text">{error}</p>}
        {events.length === 0 ? (
          <div className="history-empty">
            <span className="section-icon"><FileClock /></span>
            <p role="status">{loading ? "讀取操作紀錄中…" : error ? "目前無法顯示紀錄" : "還沒有匯入或匯出紀錄"}</p>
          </div>
        ) : (
          <div className="history-scroll" tabIndex={0} role="region" aria-label="GPX 操作紀錄表格">
            <table>
              <thead><tr><th scope="col">操作</th><th scope="col">檔案</th><th scope="col">大小</th><th scope="col">結果</th><th scope="col">時間</th></tr></thead>
              <tbody>
                {events.map((event) => (
                  <tr key={event.id}>
                    <td>
                      <span className="history-operation">
                        {event.operation === "import" ? <><ArrowUpFromLine /> 匯入</> : <><ArrowDownToLine /> 匯出</>}
                      </span>
                    </td>
                    <td>
                      {event.track_id
                        ? <button type="button" className="history-link" onClick={() => onTrack(event.track_id!)}>{event.file_name}</button>
                        : (event.file_name ?? "—")}
                    </td>
                    <td>{event.size_bytes === null ? "—" : formatFileSize(event.size_bytes)}</td>
                    <td>
                      <span className={event.error ? "event-state failed" : "event-state successful"}>
                        {event.error ? "失敗" : "成功"}
                      </span>
                      {event.error && <p className="event-error">{event.error}</p>}
                    </td>
                    <td><time className="event-time" dateTime={event.created_at}>{formatDate(event.created_at)} {formatTime(event.created_at)}</time></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {nextBefore !== null && !error && (
          <div className="history-footer">
            <Button variant="outline" className="outline-action" disabled={loading} onClick={() => {
              setLoading(true)
              setBefore(nextBefore)
            }}>{loading ? "讀取中…" : "載入更多紀錄"}</Button>
          </div>
        )}
      </Card>
    </>
  )
}
