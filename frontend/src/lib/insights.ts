import type { DateRange } from "./archive"

export interface InsightDay {
  day: string
  point_count: number
  distance_m: number
}

const millisecondsPerDay = 86_400_000
const kilometers = new Intl.NumberFormat("zh-TW", { maximumFractionDigits: 2 })

export function formatKilometers(meters: number) {
  return kilometers.format(meters / 1000)
}

export function dayIndex(day: string) {
  return Date.parse(`${day}T00:00:00Z`) / millisecondsPerDay
}

export function yearRange(year: string): DateRange {
  return { from: `${year}-01-01`, through: `${year}-12-31` }
}

export function insightSummary(days: InsightDay[]) {
  let distance = 0
  let points = 0
  let streakDays = 0
  let streakStart = ""
  let previous = -Infinity
  let longest = { count: 0, from: "", through: "" }
  let furthest: InsightDay | undefined

  for (const day of days) {
    distance += day.distance_m
    points += day.point_count
    if (day.distance_m > (furthest?.distance_m ?? 0)) furthest = day

    const current = dayIndex(day.day)
    if (current !== previous + 1) {
      streakDays = 0
      streakStart = day.day
    }
    streakDays++
    if (streakDays > longest.count) longest = { count: streakDays, from: streakStart, through: day.day }
    previous = current
  }
  return { distance, points, longest, furthest }
}
