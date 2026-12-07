import { lazy, Suspense, useEffect, useMemo, useState } from "react"
import { canvas, circleMarker, latLngBounds, layerGroup, svg, type LatLngTuple } from "leaflet"
import { CircleMarker, MapContainer, Polyline, ScaleControl, TileLayer, Tooltip, useMap } from "react-leaflet"
import { LocateFixed, Minus, Pause, Play, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { JourneyEntry } from "@/lib/archive"
import type { ReplaySelection } from "@/lib/replay"
import type { MapTrack } from "@/lib/tracks"

const mapColors = { route: "#606c38", focused: "#bc6c25", selected: "#704016", outline: "#fffef9" }
const defaultCenter: LatLngTuple = [23.7, 120.95]
const tiles = import.meta.env.VITE_MAP_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png"
const attribution = import.meta.env.VITE_MAP_ATTRIBUTION
  || '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
const MapReplay = lazy(() => import("@/components/map-replay"))

function getGeometry(tracks: MapTrack[], origin = tracks[0]?.segments[0]?.points[0]?.[1] ?? 0) {
  const bounds = latLngBounds([])
  const files = tracks.map(({ id, segments }) => {
    const lines: LatLngTuple[][] = []
    const dots: LatLngTuple[] = []
    for (const segment of segments) {
      let previous = origin
      const line = segment.points.map(([lat, lon]): LatLngTuple => {
        // Keep adjacent samples on the same copy of the world across ±180°.
        const longitude = lon + 360 * Math.round((previous - lon) / 360)
        previous = segment.kind === "waypoint" ? origin : longitude
        const position: LatLngTuple = [lat, longitude]
        bounds.extend(position)
        return position
      })
      if (segment.kind === "waypoint" || line.length === 1) {
        for (const point of line) dots.push(point)
      } else if (line.length) {
        lines.push(line)
      }
    }
    return { id, lines, dots }
  })
  return { files, bounds, origin, lines: files.flatMap((file) => file.lines) }
}

type Geometry = ReturnType<typeof getGeometry>

interface TrackMapProps {
  tracks: MapTrack[]
  focusedTracks?: MapTrack[]
  focusedDay?: string
  onClearFocus: () => void
  journeyEntry?: JourneyEntry
  journeyLabel?: string
  selectedId?: string
  replay?: ReplaySelection
}

export function TrackMap({ tracks, focusedTracks, focusedDay, onClearFocus, journeyEntry, journeyLabel, selectedId, replay }: TrackMapProps) {
  const geometry = useMemo(() => getGeometry(tracks), [tracks])
  const focus = useMemo(() => focusedTracks
    ? focusedTracks === tracks ? geometry : getGeometry(focusedTracks, geometry.origin)
    : undefined, [focusedTracks, tracks, geometry])
  const selected = (focus ?? geometry).files.find((file) => file.id === selectedId)
  const journey = useMemo(() => {
    if (!journeyEntry) return
    const { path, place, position, track_id } = journeyEntry
    const location: [number, number] = place ? [place.latitude, place.longitude] : position
    return getGeometry([{ id: track_id, segments: [{ kind: "track", points: path ?? [location] }] }], geometry.origin)
  }, [journeyEntry, geometry.origin])
  const journeyPoint = journey?.files[0]?.dots[0]
  const [pausedEntry, setPausedEntry] = useState<JourneyEntry>()
  const motionPaused = pausedEntry !== undefined && pausedEntry === journeyEntry
  const movement = journey?.lines.length ? journey.lines : undefined
  const [tileStatus, setTileStatus] = useState<"loading" | "failed" | "loaded">("loading")

  return (
    <div className="map-frame" data-motion-paused={motionPaused}>
      <MapContainer
        className="track-map"
        center={defaultCenter}
        zoom={6}
        minZoom={2}
        maxZoom={19}
        zoomControl={false}
        zoomAnimation={false}
        fadeAnimation={false}
        preferCanvas
        scrollWheelZoom
        aria-label="GPS 軌跡地圖"
      >
        <TileLayer
          attribution={attribution}
          url={tiles}
          eventHandlers={{
            tileload: () => setTileStatus("loaded"),
            tileerror: () => setTileStatus((status) => status === "loaded" ? status : "failed"),
          }}
        />
        <RouteLayers geometry={geometry} focus={focus} selected={selected} journey={journey} />
        {movement ? (
          <MovementLayers lines={movement} />
        ) : journeyPoint && journeyEntry && (
          <CircleMarker center={journeyPoint} radius={9}
            pathOptions={{ color: mapColors.outline, weight: 3, fillColor: mapColors.selected, fillOpacity: 1 }}>
            <Tooltip direction="top" offset={[0, -9]} className="journey-map-label" permanent>{journeyLabel}</Tooltip>
          </CircleMarker>
        )}
        <ScaleControl position="bottomleft" imperial={false} />
        <MapControls geometry={geometry} clearFocus={focusedDay ? onClearFocus : undefined}
          motionPaused={motionPaused} onToggleMotion={movement
            ? () => setPausedEntry(motionPaused ? undefined : journeyEntry) : undefined} />
        {replay && !journeyEntry && (
          <Suspense fallback={null}>
            <MapReplay key={`${replay.key}:${focusedDay ?? ""}`}
              selection={replay} origin={geometry.origin} focusedDay={focusedDay} />
          </Suspense>
        )}
      </MapContainer>
      {tileStatus === "failed" && <span className="map-tile-status" role="status">底圖暫時無法載入</span>}
      <div className="map-legend" aria-label="地圖圖例">
        <span><i className="legend-route" /> GPX 軌跡</span>
        {focus && focusedDay && <span><i className="legend-focused" /> {focusedDay.replaceAll("-", "/")}</span>}
        {selected && <span><i className="legend-selected" /> 選取的軌跡</span>}
      </div>
    </div>
  )
}

function MovementLayers({ lines }: { lines: LatLngTuple[][] }) {
  // Only the selected movement needs SVG for the animated stroke.
  const renderer = useMemo(() => svg({ padding: 0.25 }), [])
  useEffect(() => () => { renderer?.remove() }, [renderer])

  return (
    <>
      <Polyline renderer={renderer} positions={lines}
        pathOptions={{ color: mapColors.outline, weight: 10, interactive: false }} />
      <Polyline renderer={renderer} positions={lines}
        pathOptions={{ color: "#5753ce", weight: 6, interactive: false }} />
      <Polyline renderer={renderer} positions={lines} className="journey-movement-flow"
        pathOptions={{ color: "#faf7ff", weight: 4, interactive: false }} />
    </>
  )
}

const fitOptions = { padding: [45, 45] as [number, number], maxZoom: 16, animate: false }

function RouteLayers({ geometry, focus, selected, journey }: {
  geometry: Geometry
  focus?: Geometry
  selected?: Geometry["files"][number]
  journey?: Geometry
}) {
  const map = useMap()
  const bounds = journey?.bounds ?? (focus?.bounds.isValid() ? focus.bounds : geometry.bounds)
  const maxZoom = journey ? 18 : fitOptions.maxZoom

  useEffect(() => {
    const fit = () => {
      map.invalidateSize({ pan: false })
      if (bounds.isValid()) map.fitBounds(bounds, { ...fitOptions, maxZoom })
    }
    const observer = new ResizeObserver(fit)
    observer.observe(map.getContainer())
    map.attributionControl.setPrefix(false)
    fit()
    return () => observer.disconnect()
  }, [map, bounds, maxZoom])

  const weight = geometry.files.length > 20 ? 2.5 : 4.5
  return (
    <>
      <Polyline positions={geometry.lines} pathOptions={{ color: mapColors.outline, weight: weight + 2.5, opacity: 0.9, interactive: false }} />
      <Polyline positions={geometry.lines} pathOptions={{ color: mapColors.route, weight, opacity: 0.9, interactive: false }} />
      <WaypointLayers geometry={geometry} color={mapColors.route} selectedId={focus ? undefined : selected?.id} />
      {focus && (
        <>
          <Polyline positions={focus.lines} pathOptions={{ color: mapColors.focused, weight: 5, opacity: 1, interactive: false }} />
          <WaypointLayers geometry={focus} color={mapColors.focused} selectedId={selected?.id} />
        </>
      )}
      {selected && <Polyline positions={selected.lines} pathOptions={{ color: mapColors.selected, weight: 5, opacity: 1, interactive: false }} />}
    </>
  )
}

function WaypointLayers({ geometry, color, selectedId }: { geometry: Geometry; color: string; selectedId?: string }) {
  const map = useMap()
  const markers = useMemo(() => {
    const layers = new Map<string, ReturnType<typeof circleMarker>[]>()
    return { layers, renderer: canvas({ padding: 0.25 }) }
  }, [geometry])

  useEffect(() => {
    const layer = layerGroup().addTo(map)
    for (const file of geometry.files) {
      markers.layers.set(file.id, file.dots.map((point) => circleMarker(point, {
        renderer: markers.renderer, radius: 4, color: mapColors.outline, weight: 1,
        fillColor: color, fillOpacity: 1, interactive: false,
      }).addTo(layer)))
    }
    return () => {
      layer.remove()
      markers.renderer.remove()
      markers.layers.clear()
    }
  }, [map, geometry, color, markers])

  useEffect(() => {
    if (!selectedId) return
    const dots = markers.layers.get(selectedId) ?? []
    for (const dot of dots) dot.setStyle({ fillColor: mapColors.selected }).bringToFront()
    return () => {
      for (const dot of dots) dot.setStyle({ fillColor: color })
    }
  }, [markers, selectedId, color])

  return null
}

function MapControls({ geometry, clearFocus, motionPaused, onToggleMotion }: {
  geometry: Geometry
  clearFocus?: () => void
  motionPaused: boolean
  onToggleMotion?: () => void
}) {
  const map = useMap()
  const fit = () => {
    clearFocus?.()
    map.fitBounds(geometry.bounds, fitOptions)
  }
  const motionLabel = motionPaused ? "播放路線動畫" : "暫停路線動畫"

  return (
    <div className="map-controls">
      <div className="zoom-controls">
        <Button variant="ghost" size="icon" title="放大" aria-label="放大" onClick={() => map.zoomIn()}><Plus /></Button>
        <Button variant="ghost" size="icon" title="縮小" aria-label="縮小" onClick={() => map.zoomOut()}><Minus /></Button>
      </div>
      <Button
        variant="ghost"
        size="icon"
        title="顯示全部軌跡"
        aria-label="顯示全部軌跡"
        className="map-fit"
        disabled={!geometry.bounds.isValid()}
        onClick={fit}
      >
        <LocateFixed />
      </Button>
      {onToggleMotion && (
        <Button variant="ghost" size="icon" title={motionLabel} aria-label={motionLabel}
          className="map-fit map-motion-toggle" onClick={onToggleMotion}>
          {motionPaused ? <Play /> : <Pause />}
        </Button>
      )}
    </div>
  )
}
