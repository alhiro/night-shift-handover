// Dates and night shifts, always in the hotel's own timezone.
// A "morning" is the date the handover is read, as YYYY-MM-DD. Its shift ends at 07:00.

const MINUTE = 60_000
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** Minutes ahead of UTC. Takes "+08:00" or a zone name such as "Asia/Singapore". */
export function offsetMinutes(timezone: string, at: number): number {
  const fixed = /^([+-])(\d{2}):(\d{2})$/.exec(timezone)
  if (fixed) return (fixed[1] === '-' ? -1 : 1) * (Number(fixed[2]) * 60 + Number(fixed[3]))
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: timezone, timeZoneName: 'longOffset' }).formatToParts(at)
  const name = parts.find((part) => part.type === 'timeZoneName')?.value ?? 'GMT'
  return name === 'GMT' ? 0 : offsetMinutes(name.replace('GMT', ''), at)
}

/** The hotel's wall clock at a moment, as "YYYY-MM-DDTHH:MM:SS.sssZ". The Z is not real, only the digits matter. */
function wallClock(at: number, timezone: string): string {
  return new Date(at + offsetMinutes(timezone, at) * MINUTE).toISOString()
}

export function addDays(date: string, days: number): string {
  const day = new Date(`${date}T00:00:00Z`)
  day.setUTCDate(day.getUTCDate() + days)
  return day.toISOString().slice(0, 10)
}

/** Which morning's handover an entry belongs to. Up to and including 07:00 is that same day, later is the next. */
export function morningOf(at: number, timezone: string): string {
  const clock = wallClock(at, timezone)
  const date = clock.slice(0, 10)
  return clock.slice(11, 23) <= '07:00:00.000' ? date : addDays(date, 1)
}

export function localHour(at: number, timezone: string): number {
  return Number(wallClock(at, timezone).slice(11, 13))
}

/** "Sat 30 May" */
export function dayLabel(date: string): string {
  const day = new Date(`${date}T00:00:00Z`)
  return `${DAYS[day.getUTCDay()]} ${day.getUTCDate()} ${MONTHS[day.getUTCMonth()]}`
}

/** "Sat 30 May 00:45" */
export function timeLabel(at: number, timezone: string): string {
  const clock = wallClock(at, timezone)
  return `${dayLabel(clock.slice(0, 10))} ${clock.slice(11, 16)}`
}

/** "night of Wed 27 to Thu 28 May" */
export function nightLabel(morning: string): string {
  const evening = dayLabel(addDays(morning, -1))
  const sameMonth = evening.slice(-3) === dayLabel(morning).slice(-3)
  return `night of ${sameMonth ? evening.slice(0, -4) : evening} to ${dayLabel(morning)}`
}

export function weekday(date: string): string {
  return DAYS[new Date(`${date}T00:00:00Z`).getUTCDay()]!
}
