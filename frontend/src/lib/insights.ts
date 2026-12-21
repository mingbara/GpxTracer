import type { DateRange } from "./archive"

export interface InsightDay {
  day: string
  point_count: number
  distance_m: number
}

export interface InsightPeriod {
  range: DateRange
  label: string
  distance: number
  points: number
  activeDays: number
}

const millisecondsPerDay = 86_400_000
const kilometers = new Intl.NumberFormat("zh-TW", { maximumFractionDigits: 2 })

export function formatKilometers(meters: number) {
  return kilometers.format(meters / 1000)
}

export function distanceTicks(max: number) {
  const step = max > 0 ? Math.max(10, 10 ** Math.floor(Math.log10(max / 3))) : 1000
  const tick = Math.ceil(max / (step * 3)) * step || step
  return [3 * tick, 2 * tick, tick, 0]
}

export function dailyDistanceTotals(days: InsightDay[]) {
  let total = 0
  return days.map((day) => {
    total += day.distance_m
    return { ...day, index: dayIndex(day.day), total }
  })
}

export function dayIndex(day: string) {
  return Date.parse(`${day}T00:00:00Z`) / millisecondsPerDay
}

export function dayAt(index: number) {
  return new Date(index * millisecondsPerDay).toISOString().slice(0, 10)
}

export function yearRange(year: string): DateRange {
  return { from: `${year}-01-01`, through: `${year}-12-31` }
}

export function monthRanges(range: DateRange): DateRange[] {
  let first = `${range.from.slice(0, 7)}-01`
  const months: DateRange[] = []
  while (first <= range.through) {
    const next = new Date(`${first}T00:00:00Z`)
    next.setUTCMonth(next.getUTCMonth() + 1)
    const last = dayAt(next.getTime() / millisecondsPerDay - 1)
    months.push({
      from: first < range.from ? range.from : first,
      through: last > range.through ? range.through : last,
    })
    if (last >= range.through) break
    first = next.toISOString().slice(0, 10)
  }
  return months
}

export function insightPeriods(range: DateRange, days: InsightDay[]) {
  const start = dayIndex(range.from)
  const count = dayIndex(range.through) - start + 1
  const firstYear = Number(range.from.slice(0, 4))
  const lastYear = Number(range.through.slice(0, 4))
  const months = (lastYear - firstYear) * 12 + Number(range.through.slice(5, 7)) - Number(range.from.slice(5, 7)) + 1
  let periods: { range: DateRange; label: string }[]

  if (count <= 31) {
    periods = Array.from({ length: count }, (_, index) => {
      const day = dayAt(start + index)
      return { range: { from: day, through: day }, label: day.slice(5).replace("-", "/") }
    })
  } else if (months <= 36) {
    periods = monthRanges(range).map((month) => ({
      range: month,
      label: firstYear === lastYear ? `${Number(month.from.slice(5, 7))} 月` : month.from.slice(0, 7).replace("-", "/"),
    }))
  } else {
    const yearsPerPeriod = Math.ceil((lastYear - firstYear + 1) / 36)
    periods = []
    for (let year = firstYear; year <= lastYear; year += yearsPerPeriod) {
      const end = Math.min(year + yearsPerPeriod - 1, lastYear)
      periods.push({
        range: {
          from: year === firstYear ? range.from : yearRange(String(year).padStart(4, "0")).from,
          through: end === lastYear ? range.through : yearRange(String(end).padStart(4, "0")).through,
        },
        label: year === end ? String(year) : `${year}–${end}`,
      })
    }
  }

  let index = 0
  return periods.map(({ range, label }): InsightPeriod => {
    let distance = 0
    let points = 0
    let activeDays = 0
    while (index < days.length && days[index].day <= range.through) {
      const day = days[index++]
      distance += day.distance_m
      points += day.point_count
      activeDays++
    }
    return { range, label, distance, points, activeDays }
  })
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
