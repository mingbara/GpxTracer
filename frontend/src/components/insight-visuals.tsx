import type { DateRange } from "@/lib/archive"

function displayDay(day: string) {
  return day.replaceAll("-", "/")
}

export function displayRange({ from, through }: DateRange) {
  return from === through ? displayDay(from) : `${displayDay(from)} 至 ${displayDay(through)}`
}
