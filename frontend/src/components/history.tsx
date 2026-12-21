import { useEffect, useRef, useState } from "react"
import { ArrowDownToLine, ArrowUpFromLine, FileClock, MapPin, RefreshCw, Search, Trash2 } from "lucide-react"
import { AlertDialog } from "radix-ui"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { deleteTrack, listHistory, type HistoryOrder } from "@/lib/api"
import { formatDate, formatFileSize, formatTime, type HistoryEvent } from "@/lib/tracks"

const operations = {
  import: { name: "匯入", icon: ArrowUpFromLine },
  export: { name: "匯出", icon: ArrowDownToLine },
  delete: { name: "刪除", icon: Trash2 },
}

interface DeleteTarget {
  id: string
  fileName: string
  importedAt: string
  sizeBytes: number | null
}

interface HistoryProps {
  onTrack: (id: string) => void
  onDeleted: (id: string, fileName: string) => void
}

function formatHistoryTime(timestamp: string) {
  const milliseconds = String(new Date(timestamp).getMilliseconds()).padStart(3, "0")
  return `${formatDate(timestamp)} ${formatTime(timestamp)}.${milliseconds}`
}

export default function History({ onTrack, onDeleted }: HistoryProps) {
  const [events, setEvents] = useState<HistoryEvent[]>([])
  const [before, setBefore] = useState<number | null>(null)
  const [nextBefore, setNextBefore] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [retry, setRetry] = useState(0)
  const [draft, setDraft] = useState("")
  const [filter, setFilter] = useState({ fileName: "", exact: false })
  const [order, setOrder] = useState<HistoryOrder>("newest")
  const [target, setTarget] = useState<DeleteTarget>()
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState("")
  const searchInput = useRef<HTMLInputElement>(null)
  const deleteTrigger = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const controller = new AbortController()

    listHistory({ before, order, ...filter }, controller.signal).then(({ events, next_before }) => {
      if (controller.signal.aborted) return
      setEvents((previous) => before === null ? events : [...previous, ...events])
      setNextBefore(next_before)
    }).catch((error: Error) => {
      if (!controller.signal.aborted) setError(error.message)
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false)
    })

    return () => controller.abort()
  }, [before, filter, order, retry])

  function refresh() {
    setLoading(true)
    setError("")
    setEvents([])
    setNextBefore(null)
    setBefore(null)
    setRetry((value) => value + 1)
  }

  function findSameName(fileName: string) {
    setDraft(fileName)
    setFilter({ fileName, exact: true })
    refresh()
    searchInput.current?.focus()
  }

  async function confirmDelete() {
    if (!target || deleting) return

    setDeleting(true)
    setDeleteError("")
    try {
      await deleteTrack(target.id)
      setTarget(undefined)
      refresh()
      onDeleted(target.id, target.fileName)
    } catch (error) {
      setDeleteError((error as Error).message)
    } finally {
      setDeleting(false)
    }
  }

  return (
    <>
      <div className="page-heading">
        <div><h1>GPX 操作紀錄</h1><p>查詢匯入、匯出與刪除紀錄，或從檔名開啟地圖。</p></div>
        <Button variant="outline" className="outline-action" onClick={refresh} disabled={loading}>
          <RefreshCw /> 重新整理
        </Button>
      </div>

      <Card className="history-card">
        <form className="history-search" role="search" aria-label="依檔名搜尋" onSubmit={(event) => {
          event.preventDefault()
          setFilter({ fileName: draft.trim(), exact: false })
          refresh()
        }}>
          <label>
            檔名
            <span className="history-input">
              <Search aria-hidden />
              <input ref={searchInput} type="search" value={draft}
                onChange={(event) => setDraft(event.target.value)} placeholder="依檔名搜尋 GPX" />
            </span>
          </label>
          <Button type="submit">
            搜尋
          </Button>
          {filter.fileName && (
            <Button type="button" variant="ghost" onClick={() => {
              setDraft("")
              setFilter({ fileName: "", exact: false })
              refresh()
              searchInput.current?.focus()
            }}>清除搜尋</Button>
          )}
          <label className="history-order">
            排序
            <select value={order} onChange={(event) => {
              setOrder(event.target.value === "file_name" ? "file_name" : "newest")
              refresh()
            }}>
              <option value="newest">最新在前</option>
              <option value="file_name">檔名 A–Z</option>
            </select>
          </label>
        </form>
        {filter.exact && <p className="history-match" role="status">只顯示完整檔名相符的紀錄（區分大小寫）</p>}
        {error && <p role="alert" className="history-message error-text">{error}</p>}
        {events.length === 0 ? (
          <div className="history-empty">
            <span className="section-icon"><FileClock /></span>
            <p role="status">{
              loading ? "讀取操作紀錄中…" : error ? "目前無法顯示紀錄"
                : filter.fileName ? "找不到符合檔名的檔案。" : "還沒有 GPX 操作紀錄。"
            }</p>
          </div>
        ) : (
          <div className="history-results">
            <table role="table" aria-label="GPX 操作紀錄">
              <thead role="rowgroup">
                <tr role="row">
                  <th role="columnheader" scope="col" aria-sort={order === "file_name" ? "ascending" : undefined}>檔案</th>
                  <th role="columnheader" scope="col">操作</th>
                  <th role="columnheader" scope="col">結果</th>
                  <th role="columnheader" scope="col">大小</th>
                  <th role="columnheader" scope="col">時間</th>
                  <th role="columnheader" scope="col">管理</th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {events.map((event) => {
                  const { track_id: trackId, file_name: fileName, created_at: createdAt } = event
                  const { name, icon: Icon } = operations[event.operation]
                  const time = formatHistoryTime(createdAt)
                  const removed = !trackId && !event.error && event.operation !== "delete"
                  return (
                    <tr key={event.id} role="row">
                      <td role="cell" className="history-file">
                        {trackId
                          ? <button type="button" className="history-link" onClick={() => onTrack(trackId)}>
                              <MapPin aria-hidden /> <span>{fileName}</span>
                            </button>
                          : (fileName ?? "—")}
                        {removed && <span className="history-removed">已刪除</span>}
                      </td>
                      <td role="cell" className="history-kind"><span className="history-operation"><Icon /> {name}</span></td>
                      <td role="cell" className="history-state">
                        <span className={event.error ? "event-state failed" : "event-state successful"}>
                          {event.error ? "失敗" : "成功"}
                        </span>
                        {event.error && <p className="event-error">{event.error}</p>}
                      </td>
                      <td role="cell" className="history-size">{event.size_bytes === null ? "—" : formatFileSize(event.size_bytes)}</td>
                      <td role="cell" className="history-time"><time className="event-time" dateTime={createdAt}>{time}</time></td>
                      <td role="cell" className="history-manage">
                        {fileName && (
                          <div className="history-actions">
                            <Button type="button" variant="ghost" size="sm" aria-label={`找同名：${fileName}`}
                              onClick={() => findSameName(fileName)}>
                              <Search /> 找同名
                            </Button>
                            {event.operation === "import" && trackId && !event.error && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="history-delete"
                                aria-label={`刪除 ${fileName}（${time}）`}
                                onClick={(click) => {
                                  deleteTrigger.current = click.currentTarget
                                  setDeleteError("")
                                  setTarget({ id: trackId, fileName, importedAt: createdAt, sizeBytes: event.size_bytes })
                                }}
                              ><Trash2 /> 刪除</Button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  )
                })}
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

      <AlertDialog.Root open={!!target} onOpenChange={(open) => {
        if (!open && !deleting) setTarget(undefined)
      }}>
        <AlertDialog.Portal>
          <AlertDialog.Overlay className="delete-dialog-overlay" />
          <AlertDialog.Content className="delete-dialog" onCloseAutoFocus={(event) => {
            event.preventDefault()
            if (deleteTrigger.current?.isConnected) deleteTrigger.current.focus()
            else searchInput.current?.focus()
          }}>
            <AlertDialog.Title>刪除這個 GPX 檔案？</AlertDialog.Title>
            <AlertDialog.Description>
              <strong>{target?.fileName}</strong>
              {target && <span>匯入於 {formatHistoryTime(target.importedAt)}
                {target.sizeBytes !== null && ` · ${formatFileSize(target.sizeBytes)}`}
              </span>}
              這會永久刪除原始 GPX 和軌跡資料。操作紀錄會保留。
            </AlertDialog.Description>
            {deleteError && <p role="alert" className="error-text">{deleteError}</p>}
            <div className="delete-dialog-actions">
              <AlertDialog.Cancel asChild><Button variant="outline" disabled={deleting}>取消</Button></AlertDialog.Cancel>
              <AlertDialog.Action asChild>
                <Button variant="destructive" disabled={deleting} onClick={(event) => {
                  event.preventDefault()
                  void confirmDelete()
                }}>{deleting ? "刪除中…" : "確認刪除"}</Button>
              </AlertDialog.Action>
            </div>
          </AlertDialog.Content>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </>
  )
}
