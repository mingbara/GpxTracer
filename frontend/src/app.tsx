import { lazy, Suspense, useMemo, useRef, useState, type ChangeEvent } from "react"
import {
  Activity, ChartNoAxesCombined, CircleAlert, CircleCheck, Clock3, Download, FileClock,
  FileUp, FolderOpen, LoaderCircle, Map, MapPin, Mountain, Route, Upload, X,
} from "lucide-react"
import { ArchiveDate } from "@/components/archive-date"
import { ArchiveTimeline } from "@/components/archive-timeline"
import { DayJourney } from "@/components/day-journey"
import type { InsightSelection } from "@/components/insights"
import { TrackList } from "@/components/track-list"
import { TrackMap } from "@/components/track-map"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { exportTrack, getTrackSummary, importTrack } from "@/lib/api"
import {
  filterKey, journeyPlaceName, localDay, UNDATED, type ArchiveFilter, type DateRange, type JourneyEntry, type NamedPlace,
} from "@/lib/archive"
import { useArchive, useArchiveMap } from "@/lib/use-archive"
import { useDayJourney } from "@/lib/use-day-journey"
import { useTrackPage } from "@/lib/use-track-page"
import type { ReplaySelection } from "@/lib/replay"
import { demoFile, demoTrack } from "@/lib/demo"
import { formatDuration, formatNumber, type ArchiveMap, type TrackSummary } from "@/lib/tracks"

type Notice = { type: "error" | "success"; message: string }

const History = lazy(() => import("@/components/history"))
const Insights = lazy(() => import("@/components/insights"))
const PlaceNameDialog = lazy(() => import("@/components/place-name-dialog"))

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
  const mapTitle = useRef<HTMLHeadingElement>(null)
  const [tab, setTab] = useState("map")
  const [insightSelection, setInsightSelection] = useState<InsightSelection>()
  const [filter, setFilter] = useState<ArchiveFilter>()
  const [active, setActive] = useState<{ scope: string; track: TrackSummary }>()
  const [focus, setFocus] = useState<{ scope: string; day: string }>()
  const [journeySelection, setJourneySelection] = useState<{ day: string; revision: number; index: number; entry: JourneyEntry }>()
  const [placesRevision, setPlacesRevision] = useState(0)
  const [archiveRevision, setArchiveRevision] = useState(0)
  const [progress, setProgress] = useState<{ done: number; total: number }>()
  const [exporting, setExporting] = useState(false)
  const [notice, setNotice] = useState<Notice>()
  const [historyRevision, setHistoryRevision] = useState(0)
  const historyTrackRequest = useRef(0)
  const archive = useArchive(filter, archiveRevision)
  const showDemo = archive.calendar && !archive.selection && !archive.calendarError
  const dated = !!archive.selection && archive.selection !== UNDATED
  const focusedDay = focus?.scope === archive.scope ? focus?.day : undefined
  const selectedJourney = journeySelection?.day === focusedDay && journeySelection?.revision === archiveRevision
    ? journeySelection : undefined
  const journey = useDayJourney(tab === "map" ? focusedDay : undefined, archiveRevision, placesRevision)
  const journeyEntry = selectedJourney?.entry
  const stopAddress = selectedJourney && journey.current?.journey?.entries[selectedJourney.index]?.address
  const journeyLabel = journeyEntry && (journeyEntry.place?.name ?? stopAddress ?? journeyPlaceName(journeyEntry))
  const dayRange = useMemo(() => focusedDay ? { from: focusedDay, through: focusedDay } : undefined, [focusedDay])
  const timelineDays = archive.timeline?.data
  const focusedIndex = focusedDay ? timelineDays?.findIndex(({ day }) => day === focusedDay) ?? -1 : -1
  const sameDayAsOverview = !!dayRange && filterKey(dayRange) === archive.scope
  const dayMap = useArchiveMap(sameDayAsOverview ? undefined : dayRange, archiveRevision)
  const focusMap = sameDayAsOverview ? archive.overview : dayMap
  const files = useTrackPage(archive.selection === UNDATED ? UNDATED : dayRange, archiveRevision)
  const pinned = active?.scope === archive.scope ? active?.track : undefined
  const results = files.page?.tracks ?? []
  const tracks = pinned && !results.some((item) => item.id === pinned.id) ? [pinned, ...results] : results
  const selected = pinned ?? (archive.selection === UNDATED ? tracks[0] : showDemo ? demoTrack : undefined)
  const overview = showDemo ? demoMap : archive.overview?.data
  const uploading = progress !== undefined
  const archiveError = archive.calendarError || archive.overview?.error || archive.timeline?.error || files.error || focusMap?.error

  function reveal(item: TrackSummary) {
    const end = item.ended_at ? localDay(item.ended_at) : null
    const selection: ArchiveFilter = end ? {
      from: item.started_at ? localDay(item.started_at) : end,
      through: end,
    } : UNDATED
    const scope = filterKey(selection)
    setFilter(selection)
    setJourneySelection(undefined)
    setActive({ scope, track: item })
    setFocus(selection !== UNDATED && selection.from === selection.through
      ? { scope, day: selection.from } : undefined)
    setTab("map")
  }

  function selectTrack(track: TrackSummary) {
    if (archive.selection) {
      setJourneySelection(undefined)
      setActive({ scope: archive.scope, track })
    }
  }

  function clearFocus() {
    setFocus(undefined)
    setActive(undefined)
    setJourneySelection(undefined)
  }

  function toggleDay(day: string) {
    if (day === focusedDay) {
      clearFocus()
    } else {
      setJourneySelection(undefined)
      setFocus({ scope: archive.scope, day })
      setActive(undefined)
    }
  }

  function selectJourneyEntry(entry: JourneyEntry, index: number) {
    if (!focusedDay) return
    setActive(undefined)
    setJourneySelection({ day: focusedDay, revision: archiveRevision, index, entry: { ...entry } })
    const map = document.getElementById("track-view")
    map?.focus({ preventScroll: true })
    map?.scrollIntoView({ block: "nearest" })
  }

  function placeSaved(place: NamedPlace) {
    setJourneySelection((selection) => selection && selection === selectedJourney
      ? { ...selection, entry: { ...selection.entry, place } } : selection)
    setPlacesRevision((value) => value + 1)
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
      if (!archive.selection && tab !== "insights") reveal(latest)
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

  function trackDeleted(id: string, fileName: string) {
    historyTrackRequest.current++
    setActive((previous) => previous?.track.id === id ? undefined : previous)
    setFocus(undefined)
    setJourneySelection(undefined)
    setArchiveRevision((value) => value + 1)
    setNotice({ type: "success", message: `已刪除 ${fileName}` })
  }

  function selectRange(selection: ArchiveFilter) {
    if (filterKey(selection) !== archive.scope) {
      historyTrackRequest.current++
      setFilter(selection)
      clearFocus()
    }
  }

  function openInsightRange(range: DateRange) {
    historyTrackRequest.current++
    setFilter(range)
    clearFocus()
    setTab("map")
    requestAnimationFrame(() => mapTitle.current?.focus())
  }

  const fileList = (
    <TrackList
      tracks={tracks}
      selectedId={selected?.id}
      onSelect={selectTrack}
      onMore={files.page?.next_before ? files.loadMore : undefined}
      loadingMore={files.loadingMore}
    />
  )

  return (
    <Tabs value={tab} onValueChange={setTab} className="app">
      <a className="skip-link" href="#workspace">跳至主要內容</a>
      <header className="masthead">
        <div className="masthead-inner">
          <button type="button" className="wordmark" onClick={() => setTab("map")} aria-label="GPX Tracer 軌跡地圖">
            <span className="brand-mark"><Route size={23} strokeWidth={2.05} /></span>
            <span>GPX <strong>Tracer</strong></span>
          </button>
          <TabsList aria-label="主要導覽" className="main-nav">
            <TabsTrigger value="map"><Map /> 軌跡地圖</TabsTrigger>
            <TabsTrigger value="insights"><ChartNoAxesCombined /> 洞察</TabsTrigger>
            <TabsTrigger value="history"><FileClock /> 操作紀錄</TabsTrigger>
          </TabsList>
          <Button className="import-button" size="lg" onClick={() => picker.current?.click()} disabled={uploading}>
            {uploading ? <LoaderCircle className="animate-spin" /> : <Upload />}
            {uploading ? "匯入中…" : "匯入 GPX"}
          </Button>
          <input ref={picker} type="file" accept=".gpx,application/gpx+xml" multiple onChange={pickFile} hidden />
        </div>
      </header>

      <main id="workspace" className="workspace" tabIndex={-1}>
        {progress && (
          <p className="notice" role="status">正在匯入 GPX · {formatNumber(progress.done)} / {formatNumber(progress.total)}</p>
        )}
        {notice && (
          <div className={`notice ${notice.type}`}>
            <div className="notice-text" role={notice.type === "error" ? "alert" : "status"}>
              {notice.type === "error" ? <CircleAlert /> : <CircleCheck />}
              <span>{notice.message}</span>
            </div>
            <Button type="button" variant="ghost" size="icon" onClick={() => setNotice(undefined)} aria-label="關閉通知">
              <X />
            </Button>
          </div>
        )}

        <TabsContent value="map">
          <div className="page-heading">
            <div><h1 ref={mapTitle} tabIndex={-1}>軌跡總覽</h1><p>依日期查看路線，或點選時間軸上的一天聚焦。</p></div>
          </div>

          {archiveError && (
            <div className="notice error" role="alert">
              <CircleAlert /> {archiveError}
              <Button size="sm" variant="outline" onClick={() => setArchiveRevision((value) => value + 1)}>重試</Button>
            </div>
          )}

          <ArchiveDate latest={archive.latest} hasUndated={archive.calendar?.has_undated || filter === UNDATED}
            selected={archive.selection} onSelect={selectRange} />
          <div className="dashboard">
            {overview?.tracks.length ? (
              <TrackView
                overview={overview}
                focusMap={focusMap?.data}
                focusedDay={focusedDay}
                onClearFocus={clearFocus}
                journeyEntry={journeyEntry}
                journeyLabel={journeyLabel}
                onClearJourney={() => setJourneySelection(undefined)}
                onPlaceSaved={placeSaved}
                selectedId={selected?.id}
                selection={archive.selection}
                replay={archive.selection && archive.selection !== UNDATED && timelineDays?.length
                  ? { key: `${archive.scope}:${archiveRevision}`, range: archive.selection, days: timelineDays } : undefined}
              />
            ) : (
              <Card className="map-loading">
                <Map size={26} />
                <p role="status">{
                  overview
                    ? archive.selection === UNDATED ? "沒有無時間資料的軌跡。" : "這段日期範圍沒有軌跡。"
                    : archive.overview?.error || archive.calendarError ? "目前無法顯示軌跡地圖。" : "正在讀取軌跡地圖…"
                }</p>
                {overview && archive.latest && archive.selection !== UNDATED && (
                  <Button variant="outline" onClick={() => {
                    const latest = archive.latest
                    if (latest) selectRange({ from: latest, through: latest })
                  }}>查看最新紀錄</Button>
                )}
              </Card>
            )}

            <aside id="archive-sidebar" className="sidebar" aria-label="時間軸與軌跡摘要" tabIndex={-1}>
              {dated ? (
                <ArchiveTimeline
                  key={archive.scope}
                  days={timelineDays}
                  error={archive.timeline?.error}
                  selectedDay={focusedDay}
                  onSelectDay={toggleDay}
                >
                  <a href="#day-journey" className="journey-jump">查看當日行程</a>
                  {!files.page && !files.error && <p className="timeline-message" role="status">正在讀取當天的軌跡…</p>}
                  {fileList}
                </ArchiveTimeline>
              ) : (
                <Card className="sidebar-card">
                  <div className="panel-heading">
                    <span className="section-icon"><FolderOpen /></span>
                    <div><h2>{showDemo ? "開始使用" : "軌跡清單"}</h2><p>{
                      showDemo ? "匯入 GPX 後，即可依日期瀏覽。"
                        : files.page ? `已載入 ${formatNumber(tracks.length)} 筆`
                          : archiveError ? "目前無法讀取軌跡" : "正在讀取軌跡…"
                    }</p></div>
                  </div>
                  {!showDemo && fileList}
                  {showDemo && (
                    <div className="demo-action">
                      <Button variant="outline" className="outline-action" disabled={uploading} onClick={() => void upload([demoFile()])}>
                        <FileUp /> 匯入示範 GPX
                      </Button>
                    </div>
                  )}
                </Card>
              )}

              {focusedDay && (
                <DayJourney day={focusedDay} result={journey} selectedIndex={selectedJourney?.index}
                  previousDay={focusedIndex >= 0 ? timelineDays?.[focusedIndex + 1]?.day : undefined}
                  nextDay={focusedIndex > 0 ? timelineDays?.[focusedIndex - 1]?.day : undefined}
                  onDayChange={toggleDay} onSelectEntry={selectJourneyEntry} />
              )}

              {selected && (
                <Card className="sidebar-card">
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
                  {selected.id !== demoTrack.id && (
                    <Button variant="outline" className="export-action" onClick={download} disabled={exporting}>
                      {exporting ? <LoaderCircle className="animate-spin" /> : <Download />}
                      {exporting ? "匯出中…" : "匯出 GPX"}
                    </Button>
                  )}
                </Card>
              )}
            </aside>
          </div>
        </TabsContent>

        <TabsContent value="insights">
          {tab === "insights" && (
            <Suspense fallback={<p role="status">載入洞察中…</p>}>
              <Insights
                calendar={archive.calendar}
                calendarError={archive.calendarError}
                revision={archiveRevision}
                selection={insightSelection}
                onSelect={setInsightSelection}
                onMap={openInsightRange}
                onImport={() => picker.current?.click()}
                onRetryCalendar={() => setArchiveRevision((value) => value + 1)}
                uploading={uploading}
              />
            </Suspense>
          )}
        </TabsContent>

        <TabsContent value="history">
          {tab === "history" && (
            <Suspense fallback={<p role="status">載入操作紀錄中…</p>}>
              <History key={historyRevision} onTrack={openHistoryTrack} onDeleted={trackDeleted} />
            </Suspense>
          )}
        </TabsContent>
      </main>
    </Tabs>
  )
}

function TrackView({
  overview, focusMap, focusedDay, onClearFocus, journeyEntry, journeyLabel, onClearJourney, onPlaceSaved, selectedId, selection, replay,
}: {
  overview: ArchiveMap
  focusMap?: ArchiveMap
  focusedDay?: string
  onClearFocus: () => void
  journeyEntry?: JourneyEntry
  journeyLabel?: string
  onClearJourney: () => void
  onPlaceSaved: (place: NamedPlace) => void
  selectedId?: string
  selection?: ArchiveFilter
  replay?: ReplaySelection
}) {
  const label = !selection ? demoTrack.name : selection === UNDATED ? "無時間資料"
    : selection.from === selection.through ? selection.from.replaceAll("-", "/")
      : `${selection.from.replaceAll("-", "/")} 至 ${selection.through.replaceAll("-", "/")}`

  return (
    <section id="track-view" className="track-view" aria-label="所選日期範圍的軌跡地圖" tabIndex={-1}>
      <Card className="map-card">
        <div className="map-card-header">
          <div className="panel-heading">
            <span className="section-icon"><Map /></span>
            <div><h2>路線地圖</h2><p>{label}</p></div>
          </div>
          <div className="map-card-actions">
            {selection
              ? <span className="map-count"><Route />{formatNumber(overview.tracks.length)} 筆軌跡</span>
              : <span className="map-count demo-tag">示範軌跡</span>}
            {selection && selection !== UNDATED && (
              <a className="section-jump" href="#archive-sidebar">前往時間軸</a>
            )}
          </div>
        </div>
        {journeyEntry && (
          <div className="map-journey-selection">
            <strong role="status">
              {journeyEntry.kind === "move" ? <><Route /> 移動路段</> : <><MapPin /> <span>{journeyLabel}</span></>}
            </strong>
            {journeyEntry.kind !== "move" && (
              <Suspense fallback={<Button variant="outline" className="outline-action" disabled>編輯地點</Button>}>
                <PlaceNameDialog entry={journeyEntry} onSaved={onPlaceSaved} />
              </Suspense>
            )}
            <Button type="button" size="icon" variant="ghost" aria-label="清除行程定位" onClick={onClearJourney}><X /></Button>
          </div>
        )}
        <TrackMap
          tracks={overview.tracks}
          focusedTracks={focusMap?.tracks}
          focusedDay={focusedDay}
          onClearFocus={onClearFocus}
          journeyEntry={journeyEntry}
          journeyLabel={journeyLabel}
          selectedId={selection ? selectedId : undefined}
          replay={replay}
        />
        {(overview.sampled || focusMap?.sampled) && <p className="sampled-track">地圖使用抽樣預覽。匯出 GPX 可取得所有記錄點。</p>}
      </Card>
    </section>
  )
}
