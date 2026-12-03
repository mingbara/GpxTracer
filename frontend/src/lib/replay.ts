import type { DateRange, TimelineDay } from "./archive"

export interface ReplaySelection {
  key: string
  range: DateRange
  days: TimelineDay[]
}

type Position = [number, number]

export interface ReplayDay {
  runs: [number, number, number][][]
  density: number[]
  sampled: boolean
}

export interface ReplayFrame {
  time: number
  position: Position
  next?: ReplayFrame
}

export function replayFrames(day: ReplayDay, origin: number) {
  const frames: ReplayFrame[] = []
  for (const run of day.runs) {
    let longitude = origin
    let previous: ReplayFrame | undefined
    for (const [time, lat, lon] of run) {
      longitude = lon + 360 * Math.round((longitude - lon) / 360)
      const frame: ReplayFrame = { time, position: [lat, longitude] }
      if (previous) previous.next = frame
      frames.push(frame)
      previous = frame
    }
  }
  return frames.sort((a, b) => a.time - b.time)
}

function nextFrameIndex(frames: ReplayFrame[], time: number) {
  let first = 0
  let end = frames.length
  while (first < end) {
    const middle = Math.floor((first + end) / 2)
    if (frames[middle].time <= time) first = middle + 1
    else end = middle
  }
  return first
}

export function replayPosition(frames: ReplayFrame[], time: number): Position | undefined {
  const frame = frames[nextFrameIndex(frames, time) - 1]
  if (!frame) return
  if (frame.time === time) return frame.position
  const next = frame.next
  if (!next || time >= next.time) return
  const fraction = (time - frame.time) / (next.time - frame.time)
  return [
    frame.position[0] + (next.position[0] - frame.position[0]) * fraction,
    frame.position[1] + (next.position[1] - frame.position[1]) * fraction,
  ]
}

export function skipReplayGap(frames: ReplayFrame[], time: number) {
  const index = nextFrameIndex(frames, time)
  const previous = frames[index - 1]
  if (previous && (previous.time === time || (previous.next && time < previous.next.time))) return time
  return frames[index]?.time ?? time
}

export function snapReplayTime(frames: ReplayFrame[], time: number, tolerance: number) {
  if (replayPosition(frames, time)) return time
  const index = nextFrameIndex(frames, time)
  const before = frames[index - 1]?.time ?? -Infinity
  const after = frames[index]?.time ?? Infinity
  const nearest = time - before <= after - time ? before : after
  return Math.abs(nearest - time) <= tolerance ? nearest : time
}
