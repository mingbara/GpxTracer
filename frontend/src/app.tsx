import { useRef, useState, type ChangeEvent } from "react"
import {
  Activity, ChevronRight, CircleAlert, CircleCheck, Clock3, Download, FileClock,
  FileUp, FolderOpen, LoaderCircle, Map, MapPin, Mountain, Route, Upload,
} from "lucide-react"
import { ArchiveDate } from "@/components/archive-date"
import { History } from "@/components/history"
import { TrackMap } from "@/components/track-map"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { exportTrack, getTrackSummary, importTrack } from "@/lib/api"
import { filterKey, localDay, UNDATED, type ArchiveFilter } from "@/lib/archive"
import { useArchive } from "@/lib/use-archive"
import { demoFile, demoTrack } from "@/lib/demo"
import { formatDuration, formatNumber, type ArchiveMap, type TrackSummary } from "@/lib/tracks"

type Notice = { type: "error" | "success"; message: string }

const demoMap: ArchiveMap = {
  tracks: [{
    id: demoTrack.id,
    segments: demoTrack.segments.map(({ kind, points }) => ({
      kind,
      points: points.map(({ lat, lon }) => [lat, lon]),
    })),
  }],
  sampled: false,
}

export default function App() {
  const picker = useRef<HTMLInputElement>(null)
  const [tab, setTab] = useState("map")
  const [filter, setFilter] = useState<ArchiveFilter>()
  const [active, setActive] = useState<{ scope: string; track: TrackSummary }>()
  const [archiveRevision, setArchiveRevision] = useState(0)
  const [progress, setProgress] = useState<{ done: number; total: number }>()
  const [exporting, setExporting] = useState(false)
  const [notice, setNotice] = useState<Notice>()
  const [historyRevision, setHistoryRevision] = useState(0)
  const historyTrackRequest = useRef(0)
  const archive = useArchive(filter, archiveRevision)
  const showDemo = archive.calendar && !archive.selection && !archive.calendarError
  const pinned = active?.scope === archive.scope ? active?.track : undefined
  const results = archive.current?.tracks ?? []
  const tracks = pinned && !results.some((item) => item.id === pinned.id) ? [pinned, ...results] : results
  const selected = pinned ?? tracks[0] ?? (showDemo ? demoTrack : undefined)
  const overview = showDemo ? demoMap : archive.currentMap
  const uploading = progress !== undefined
  const archiveError = archive.calendarError || archive.listError || archive.mapError

  function reveal(item: TrackSummary) {
    const day = item.ended_at ? localDay(item.ended_at) : null
    const selection: ArchiveFilter = day ? { from: day, through: day } : UNDATED
    setFilter(selection)
    setActive({ scope: filterKey(selection), track: item })
    setTab("map")
  }

  async function upload(files: File[]) {
    if (!files.length) return

    setNotice(undefined)
    setProgress({ done: 0, total: files.length })
    let latest: TrackSummary | undefined
    let successes = 0
    let firstError = ""
    for (const [index, file] of files.entries()) {
      try {
        latest = await importTrack(file)
        successes++
      } catch (error) {
        if (!firstError) {
          const message = (error as Error).message
          firstError = files.length === 1 ? message : `${file.name}（${message}）`
        }
      }
      setProgress({ done: index + 1, total: files.length })
    }

    if (latest) {
      if (!archive.selection) reveal(latest)
      setArchiveRevision((value) => value + 1)
    }
    setProgress(undefined)
    setHistoryRevision((value) => value + 1)
    if (files.length === 1) {
      setNotice(latest
        ? { type: "success", message: `已匯入 ${latest.file_name}` }
        : { type: "error", message: firstError })
    } else {
      const failed = files.length - successes
      setNotice({
        type: failed ? "error" : "success",
        message: failed ? `已匯入 ${successes} 個檔案，${failed} 個失敗。第一個失敗檔案為 ${firstError}` : `已匯入 ${successes} 個檔案。`,
      })
    }
  }

  function pickFile(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? [])
    event.currentTarget.value = ""
    if (!uploading) void upload(files)
  }

  async function download() {
    if (!selected) return

    setNotice(undefined)
    setExporting(true)
    try {
      await exportTrack(selected)
      setNotice({ type: "success", message: `已匯出 ${selected.file_name}` })
    } catch (error) {
      setNotice({ type: "error", message: (error as Error).message })
    } finally {
      setExporting(false)
      setHistoryRevision((value) => value + 1)
    }
  }

  async function openHistoryTrack(id: string) {
    const request = ++historyTrackRequest.current
    try {
      const item = await getTrackSummary(id)
      if (request === historyTrackRequest.current) reveal(item)
    } catch (error) {
      if (request === historyTrackRequest.current) {
        setNotice({ type: "error", message: (error as Error).message })
      }
    }
  }

  function selectRange(selection: ArchiveFilter) {
    if (filterKey(selection) !== archive.scope) {
      historyTrackRequest.current++
      setFilter(selection)
      setActive(undefined)
    }
  }

  return (
    <Tabs value={tab} onValueChange={setTab} className="app">
      <header className="masthead">
        <div className="masthead-inner">
          <button type="button" className="wordmark" onClick={() => setTab("map")} aria-label="GPX Tracer 軌跡地圖">
            <span className="brand-mark"><Route size={23} strokeWidth={2.05} /></span>
            <span>GPX <strong>Tracer</strong></span>
          </button>
          <TabsList aria-label="主要導覽" className="main-nav">
            <TabsTrigger value="map"><Map /> 軌跡地圖</TabsTrigger>
            <TabsTrigger value="history"><FileClock /> 操作紀錄</TabsTrigger>
          </TabsList>
          <Button className="import-button" size="lg" onClick={() => picker.current?.click()} disabled={uploading}>
            {uploading ? <LoaderCircle className="animate-spin" /> : <Upload />}
            {uploading ? "匯入中…" : "匯入 GPX"}
          </Button>
          <input ref={picker} type="file" accept=".gpx,application/gpx+xml" multiple onChange={pickFile} hidden />
        </div>
      </header>

      <main className="workspace">
        {progress && (
          <p className="notice" role="status">正在匯入 GPX · {formatNumber(progress.done)} / {formatNumber(progress.total)}</p>
        )}
        {notice && (
          <div className={`notice ${notice.type}`} role={notice.type === "error" ? "alert" : "status"}>
            {notice.type === "error" ? <CircleAlert /> : <CircleCheck />}
            {notice.message}
          </div>
        )}

        <TabsContent value="map">
          <div className="page-heading">
            <div><h1>軌跡總覽</h1><p>選擇日期範圍，在同一張地圖瀏覽 GPS 軌跡。</p></div>
            {selected && selected.id !== demoTrack.id && (
              <Button variant="outline" className="outline-action" onClick={download} disabled={exporting}>
                {exporting ? <LoaderCircle className="animate-spin" /> : <Download />}
                {exporting ? "匯出中…" : "匯出 GPX"}
              </Button>
            )}
          </div>

          {archiveError && (
            <div className="notice error" role="alert">
              <CircleAlert /> {archiveError}
              <Button size="sm" variant="outline" onClick={() => setArchiveRevision((value) => value + 1)}>重試</Button>
            </div>
          )}

          <div className="dashboard">
            <aside className="sidebar" aria-label="日期、軌跡清單與摘要">
              <ArchiveDate latest={archive.latest} hasUndated={archive.calendar?.has_undated || filter === UNDATED}
                selected={archive.selection} onSelect={selectRange} />
              <Card className="sidebar-card">
                <div className="panel-heading">
                  <span className="section-icon"><FolderOpen /></span>
                  <div><h2>軌跡清單</h2><p>{
                    showDemo ? "0 筆已匯入"
                      : archive.current ? `已載入 ${formatNumber(tracks.length)} 筆`
                        : archiveError ? "目前無法讀取軌跡" : "正在讀取軌跡…"
                  }</p></div>
                </div>
                <div className="track-list">
                  {(showDemo ? [demoTrack] : tracks).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className="track-item"
                      aria-pressed={selected?.id === item.id}
                      onClick={() => archive.selection && setActive({ scope: archive.scope, track: item })}
                    >
                      <span className="track-item-icon"><Route size={19} /></span>
                      <span className="track-item-label">
                        <strong>{item.name}</strong>
                        <small>{item.id === demoTrack.id ? "示範軌跡" : item.file_name}</small>
                      </span>
                      <ChevronRight className="track-chevron" size={16} aria-hidden />
                    </button>
                  ))}
                </div>
                {showDemo && (
                  <div className="demo-action">
                    <Button variant="outline" className="outline-action" disabled={uploading} onClick={() => void upload([demoFile()])}>
                      <FileUp /> 匯入示範 GPX
                    </Button>
                  </div>
                )}
                {archive.current?.next_before && (
                  <Button variant="outline" className="archive-more" disabled={archive.loadingMore} onClick={archive.loadMore}>
                    {archive.loadingMore ? "讀取中…" : "載入更多軌跡"}
                  </Button>
                )}
              </Card>

              {selected && (
                <Card className="sidebar-card stats-card">
                  <div className="panel-heading">
                    <span className="section-icon"><Activity /></span>
                    <div><h2>原檔摘要</h2><p>{selected.file_name}</p></div>
                  </div>
                  <dl className="track-stats">
                    <div><dt><Route /> 總距離</dt><dd>{(selected.distance_m / 1000).toFixed(2)} <small>km</small></dd></div>
                    <div><dt><Clock3 /> 經過時間</dt><dd>{formatDuration(selected.started_at, selected.ended_at)}</dd></div>
                    <div><dt><Mountain /> 累計爬升</dt><dd>{selected.ascent_m === null ? "—" : <>{formatNumber(Math.round(selected.ascent_m))} <small>m</small></>}</dd></div>
                    <div><dt><MapPin /> GPS 點數</dt><dd>{formatNumber(selected.point_count)}</dd></div>
                  </dl>
                </Card>
              )}
            </aside>

            {overview?.tracks.length ? (
              <TrackView overview={overview} selectedId={selected?.id} selection={archive.selection} />
            ) : (
              <Card className="map-loading">
                <Map size={26} />
                <p role="status">{
                  overview
                    ? archive.selection === UNDATED ? "沒有無時間資料的軌跡。" : "這段日期範圍沒有軌跡。"
                    : archive.mapError || archive.calendarError ? "目前無法顯示軌跡地圖。" : "正在讀取軌跡地圖…"
                }</p>
              </Card>
            )}
          </div>
        </TabsContent>

        <TabsContent value="history">
          {tab === "history" && <History key={historyRevision} onTrack={openHistoryTrack} />}
        </TabsContent>
      </main>
    </Tabs>
  )
}

function TrackView({ overview, selectedId, selection }: {
  overview: ArchiveMap
  selectedId?: string
  selection?: ArchiveFilter
}) {
  const label = !selection ? demoTrack.name : selection === UNDATED ? "無時間資料"
    : selection.from === selection.through ? selection.from.replaceAll("-", "/")
      : `${selection.from.replaceAll("-", "/")} 至 ${selection.through.replaceAll("-", "/")}`

  return (
    <section className="track-view" aria-label="所選日期範圍的軌跡地圖">
      <Card className="map-card">
        <div className="map-card-header">
          <div className="panel-heading">
            <span className="section-icon"><Map /></span>
            <div><h2>路線地圖</h2><p>{label}</p></div>
          </div>
          {selection && <span className="map-count">{formatNumber(overview.tracks.length)} 筆軌跡</span>}
        </div>
        <TrackMap tracks={overview.tracks} selectedId={selection ? selectedId : undefined} />
        {overview.sampled && <p className="sampled-track">地圖使用抽樣預覽。匯出 GPX 可取得所有記錄點。</p>}
      </Card>
    </section>
  )
}
