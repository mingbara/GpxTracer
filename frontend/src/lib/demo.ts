import gpx from "./demo.gpx?raw"
import type { Point, Track } from "./tracks"

const name = "brisbane-river-walk.gpx"
const xml = new DOMParser().parseFromString(gpx, "application/xml")
const points: Point[] = Array.from(xml.getElementsByTagName("trkpt"), (point) => ({
  lat: Number(point.getAttribute("lat")),
  lon: Number(point.getAttribute("lon")),
  elevation: Number(point.getElementsByTagName("ele")[0].textContent),
  time: point.getElementsByTagName("time")[0].textContent,
}))
let distance = 0
let ascent = 0
const radians = Math.PI / 180
for (let i = 1; i < points.length; i++) {
  const a = points[i - 1]
  const b = points[i]
  const h = Math.sin((b.lat - a.lat) * radians / 2) ** 2
    + Math.cos(a.lat * radians) * Math.cos(b.lat * radians)
    * Math.sin((b.lon - a.lon) * radians / 2) ** 2
  distance += 2 * 6_371_000 * Math.asin(Math.sqrt(h))
  ascent += Math.max(0, (b.elevation ?? 0) - (a.elevation ?? 0))
}

export const demoFile = () => new File([gpx], name, { type: "application/gpx+xml" })

export const demoTrack: Track = {
  id: "demo",
  name: xml.getElementsByTagName("name")[0].textContent ?? name,
  file_name: name,
  size_bytes: new TextEncoder().encode(gpx).byteLength,
  point_count: points.length,
  distance_m: distance,
  ascent_m: ascent,
  started_at: points[0].time,
  ended_at: points.at(-1)?.time ?? null,
  imported_at: "",
  segments: [{ kind: "track", points }],
}
