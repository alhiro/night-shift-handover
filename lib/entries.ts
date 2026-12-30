import type { HandoverRequest, HotelEvent } from './input.ts'
import type { Log } from './log.ts'
import { looksForeign, readBlocks, readByRules, type Ask, type Reading } from './reader.ts'
import { addDays, localHour, MONTHS, morningOf, nightLabel, timeLabel, weekday } from './time.ts'
import { findNear, findRooms, findTopic, TOPICS, type Topic } from './topics.ts'

/** One logged matter, from an event or from the night log. */
export interface Entry {
  id: string
  morning: string // the handover this entry belongs to
  when: string // "Sat 30 May 00:45", or the night when the log gives no clock time
  hour: number | null
  quote: string // the original words
  text: string // the same in English, for the word rules
  language: string // "en", another code, or "unknown" when it could not be translated
  topic: Topic
  rooms: string[]
  near: string | null
  open: boolean
  flags: string[] // what is incomplete or odd about this entry
  event: HotelEvent | null // null when it comes from the night log
}

/** A greeting or sign-off in the log. It is no item, but the reader can still see that it was left out. */
export interface LeftOut {
  id: string
  when: string
  text: string
}

const CLOSED = ['resolved', 'closed', 'done', 'completed']
const OPEN = ['unresolved', 'pending', 'open']
const TO_DO = /\b(holding|needs? to|waiting for|pending|not yet|still (waiting|needs?|to)|will (come|return|collect|call)|to be (collected|done|fixed|confirmed)|follow[- ]?up)\b/i
const ROUTINE: Record<string, Topic> = { check_in: 'checkin', walk_in: 'walkin' }

const topicOfType = (event: HotelEvent) => findTopic((event.type ?? '').replaceAll('_', ' '))

/** The word rules read the events. The model only gets what they cannot read: another language, or no known topic. */
const isUnclear = (event: HotelEvent) =>
  looksForeign(event.description) || (event.description.trim() !== '' && findTopic(event.description) === 'other' && topicOfType(event) === 'other')

/** `reading` is only there for an unclear description. */
function fromEvent(event: HotelEvent, timezone: string, reading: Reading | undefined): Entry {
  const at = Date.parse(event.timestamp)
  const type = event.type ?? ''
  const status = event.status?.toLowerCase() ?? ''
  const text = reading?.english ?? event.description
  const closed = CLOSED.includes(status)
  const flags: string[] = []

  let topic = reading?.topic ?? findTopic(text)
  if (topic === 'other') topic = topicOfType(event)
  if (type === 'guest_message') topic = 'guestNote'
  else if (closed && ROUTINE[type]) topic = ROUTINE[type]

  // The status and the words should agree. When they do not, keep it open and say so.
  const toDo = closed && TO_DO.test(text)
  if (toDo) flags.push('Marked resolved in the system, but the text says something is still to be done.')
  if (!closed && !OPEN.includes(status)) flags.push(status ? `Unknown status "${event.status}", treated as open.` : 'No status was logged, treated as open.')
  if (OPEN.includes(status) && !readByRules(text).open) flags.push(`The text reads as finished, but the status is "${event.status}".`)
  if (event.description.trim() === '') flags.push('The entry has no description.')

  return {
    id: event.id,
    morning: morningOf(at, timezone),
    when: timeLabel(at, timezone),
    hour: localHour(at, timezone),
    quote: event.description,
    text,
    language: reading ? (reading.english ? reading.language : 'unknown') : 'en',
    topic,
    rooms: event.room ? [event.room] : (reading?.rooms ?? findRooms(text)),
    near: event.room ? null : findNear(text),
    open: !closed || toDo,
    flags,
    event,
  }
}

function fromLog(reading: Reading, id: string, morning: string): Entry {
  const text = reading.english ?? reading.quote
  return {
    id,
    morning,
    when: nightLabel(morning),
    hour: null,
    quote: reading.quote,
    text,
    language: reading.english ? reading.language : 'unknown',
    topic: reading.topic,
    rooms: reading.rooms,
    near: findNear(text),
    open: reading.open,
    flags: [],
    event: null,
  }
}

const MONTH = MONTHS.join('|')
const DATES = [
  { pattern: /\b(\d{4})-(\d{2})-(\d{2})\b/g, order: 'ymd' },
  { pattern: new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTH})[a-z]*\\.?(?:\\s+(\\d{4}))?`, 'gi'), order: 'dmy' },
  { pattern: new RegExp(`\\b(${MONTH})[a-z]*\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s+(\\d{4}))?`, 'gi'), order: 'mdy' },
  { pattern: /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/g, order: 'dmy' },
  { pattern: /(\d{1,2})月(\d{1,2})日/g, order: 'mdy' },
]

/** Dates written in a heading. Without a year, take the one closest to the requested morning. */
export function findDates(line: string, near: string): string[] {
  for (const { pattern, order } of DATES) {
    const dates = [...line.matchAll(pattern)].flatMap((match) => {
      const part = (letter: string) => match[order.indexOf(letter) + 1]
      const word = part('m')!
      const month = /\d/.test(word) ? Number(word) : MONTHS.findIndex((name) => name.toLowerCase() === word.slice(0, 3).toLowerCase()) + 1
      const nearYear = Number(near.slice(0, 4))
      const years = part('y') ? [Number(part('y'))] : [nearYear, nearYear - 1, nearYear + 1]
      const options = years
        .map((year) => new Date(Date.UTC(year, month - 1, Number(part('d')))))
        .filter((date) => date.getUTCMonth() === month - 1)
        .map((date) => date.toISOString().slice(0, 10))
      const distance = (date: string) => Math.abs(Date.parse(date) - Date.parse(near))
      return options.sort((a, b) => distance(a) - distance(b)).slice(0, 1)
    })
    if (dates.length > 0) return dates.sort()
  }
  return []
}

// Where a text can turn to another matter: after a sentence, also in Chinese, and before a room, as in "and 502 has".
// "Mr. Chen" and "6 a.m. today" are not sentence ends.
const TURN = /(?<=(?<!\b(?:Mr|Mrs|Ms|Dr|No|St|a\.m|p\.m))[.!?]\s+|[。！？])(?=\S)|(?<=[,;]\s|\band\s)(?=(?:room )?\d{3,4}\b)/i
const SENTENCE_END = /[.!?。！？]\s*$/

/** True when the next piece of text turns to another matter than the text before it. */
function turnsAway(piece: string, current: string, inBullet: boolean): boolean {
  const [rooms, roomsBefore] = [findRooms(piece), findRooms(current)]
  const [topic, topicBefore] = [findTopic(piece), findTopic(current)]
  const otherRoom = rooms.length > 0 && roomsBefore.length > 0 && !rooms.some((room) => roomsBefore.includes(room))
  // A bullet or a sentence is meant to be one matter. It takes another room and another topic to split it.
  if (inBullet || !SENTENCE_END.test(current)) return otherRoom && topic !== topicBefore && topic !== 'other' && topicBefore !== 'other'
  if (rooms.length > 0 && roomsBefore.length > 0) return otherRoom
  if (rooms.length > 0) return topic !== 'other' || topicBefore === 'other'
  if (topic === 'other' || topic === topicBefore) return false
  // "Ambulance called" belongs to the room before it. "Coffee machine is broken" does not, "TV is broken too" does.
  return roomsBefore.length === 0 || (TOPICS[topic].building === true && !/\b(also|too|there|as well)\b/i.test(piece))
}

/** Cuts a text where it turns to another matter. Code does this, not the model, so every run cuts the same way. */
function splitMatters(text: string, inBullet: boolean): string[] {
  const blocks: string[] = []
  for (const piece of text.split(TURN)) {
    if (blocks.length === 0 || turnsAway(piece, blocks.at(-1)!, inBullet)) blocks.push(piece)
    else blocks[blocks.length - 1] += piece
  }
  return blocks.map((block) => block.trim().replace(/(,|;|\band)$/i, '').trim())
}

interface Night {
  morning: string
  blocks: string[]
}

const isHeading = (line: string) =>
  line.length < 140 && (/^\s*#/.test(line) || (/^\W*(night|shift|date|malam|tanggal)\b/i.test(line) && !/[.!?]\s*$/.test(line)))

const BULLET = /^\s*(?:[-*•–]|\d{1,2}[.)])\s+/

/** Splits the free-text log into nights, and each night into blocks: one for every matter. */
export function splitLog(prose: string, morningDate: string): { nights: Night[]; warnings: string[] } {
  const nights: Night[] = []
  const before: string[] = [] // text above the first dated heading
  const warnings: string[] = []
  let blocks = before
  let current = ''
  const flush = () => {
    const block = current.replace(BULLET, '').trim()
    if (block !== '') blocks.push(...splitMatters(block, BULLET.test(current)))
    current = ''
  }

  for (const line of prose.split('\n')) {
    const dates = isHeading(line) ? findDates(line, morningDate) : []
    if (dates.length > 0) {
      flush()
      const last = dates.at(-1)!
      const isMorning = dates.length > 1 || (/\bmorning\b/i.test(line) && !/\bnight\b/i.test(line))
      const morning = isMorning ? last : addDays(last, 1)
      let night = nights.find((known) => known.morning === morning)
      if (!night) nights.push((night = { morning, blocks: [] }))
      blocks = night.blocks
      const said = /\b(mon|tue|wed|thu|fri|sat|sun)[a-z]*\s+\d/i.exec(line)?.[1]
      if (said && weekday(dates[0]!).toLowerCase() !== said.toLowerCase()) {
        warnings.push(`The log heading "${line.replace(/^#+\s*/, '').trim()}" does not match the calendar: ${dates[0]} is a ${weekday(dates[0]!)}. The date was used.`)
      }
    } else if (line.trim() === '' || /^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      flush()
    } else {
      if (BULLET.test(line)) flush()
      current += (current ? '\n' : '') + line
    }
  }
  flush()

  // Titles and quoted notes above the first night explain the file. Anything else up there is a real entry.
  const loose = nights.length > 0 ? before.filter((block) => !/^\s*[#>]/.test(block)) : before
  if (loose.length > 0) {
    const target = nights[0] ?? { morning: morningDate, blocks: [] }
    if (nights.length === 0) {
      nights.push(target)
      warnings.push(`The night log has no date. It was read as the log for the ${nightLabel(morningDate)}; check that it is.`)
    }
    target.blocks.unshift(...loose)
  }
  return { nights, warnings }
}

/** Reads events and log text into one list, oldest first. Entries after the requested morning are left out. */
export async function readEntries(request: HandoverRequest, ask: Ask | null, log: Log) {
  const { hotel, morningDate } = request
  const warnings: string[] = []

  // Feeds repeat themselves. Drop exact copies, keep and flag a changed one.
  const events: HotelEvent[] = []
  const seen = new Map<string, string>()
  for (const event of request.events) {
    const body = JSON.stringify(event)
    if (seen.get(event.id) === body) continue
    if (seen.has(event.id)) {
      warnings.push(`Two different events share the id ${event.id}. Both are shown.`)
      events.push({ ...event, id: `${event.id}#${events.length + 1}` })
    } else {
      seen.set(event.id, body)
      events.push(event)
    }
  }
  const upToMorning = events.filter((event) => morningOf(Date.parse(event.timestamp), hotel.timezone) <= morningDate)

  const { nights, warnings: logWarnings } = splitLog(request.proseText, morningDate)
  warnings.push(...logWarnings)
  const readNights = nights.filter((night) => night.morning <= morningDate)
  const unclear = [...Map.groupBy(upToMorning.filter(isUnclear), (event) => morningOf(Date.parse(event.timestamp), hotel.timezone)).values()]

  // One call per night, so a night that was read once gives the same answer on every later morning.
  const [eventsRead, nightsRead] = await Promise.all([
    Promise.all(unclear.map((night) => readBlocks(night.map((event) => event.description), ask, log))),
    Promise.all(readNights.map((night) => readBlocks(night.blocks, ask, log))),
  ])
  const readings = new Map(unclear.flatMap((night, index) => night.map((event, position) => [event, eventsRead[index]!.readings[position]!])))

  const entries: Entry[] = upToMorning
    .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp))
    .map((event) => fromEvent(event, hotel.timezone, readings.get(event)))

  const leftOut: LeftOut[] = []
  readNights.forEach((night, index) => {
    nightsRead[index]!.readings.forEach((reading, position) => {
      const id = `log-${night.morning}-${String(position + 1).padStart(2, '0')}`
      if (reading.chatter) leftOut.push({ id, when: nightLabel(night.morning), text: reading.quote })
      else entries.push(fromLog(reading, id, night.morning))
    })
  })
  // The sort is stable: within a night, log text comes after the events because it is written at the end of the shift.
  entries.sort((a, b) => a.morning.localeCompare(b.morning))

  const usedModel = [...eventsRead, ...nightsRead].every((read) => read.usedModel)
  if (!usedModel) warnings.push('Part of this was read without the language model. Compare the items with their source.')
  log('entries_read', {
    entries: entries.length,
    chatter: leftOut.map(({ id }) => id),
    leftOutAfterMorning: events.length - upToMorning.length,
    nightsLeftOut: nights.length - readNights.length,
    reader: usedModel ? 'model' : 'rules',
  })

  // Nights in the past week, after the first logged one, that nobody wrote anything about.
  const logged = new Set([...entries.map((entry) => entry.morning), ...readNights.filter((night) => night.blocks.length > 0).map((night) => night.morning)])
  const first = [...logged].sort()[0]
  const week = [6, 5, 4, 3, 2, 1, 0].map((days) => addDays(morningDate, -days))
  const missingNights = first ? week.filter((day) => day > first && !logged.has(day)) : []
  return { entries, leftOut, warnings, missingNights, nothingLogged: !first }
}
