import { readEntries, type Entry, type LeftOut } from './entries.ts'
import { findFlags, isForTool, join, whichWeekday } from './flags.ts'
import type { HandoverRequest } from './input.ts'
import type { Log } from './log.ts'
import type { Ask } from './reader.ts'
import { isOpen, last, linkThreads, prioritise, stateOf, type Priority, type State, type Thread } from './threads.ts'
import { addDays, nightLabel } from './time.ts'
import { findAreas, TOPICS } from './topics.ts'

export interface Item {
  id: string
  title: string
  action: string | null
  detail: string // what was logged, word for word or as a marked translation
  flags: string[] // what is incomplete or contradictory in the records
  text: string // all of the above in one string
  priority: Priority
  reason: string // the rule behind the priority
  state: State
  refs: string[]
}

export interface Source {
  text: string // the original event description, or an exact excerpt of the night log
  when: string
  room?: string | null // the rest is only there when it was logged
  guest?: string | null
  status?: string | null
  translation?: string
}

export interface Handover {
  morningDate: string
  hotel: { id: string; name: string }
  items: Item[]
  sources: Record<string, Source>
  leftOut: LeftOut[]
  warnings: string[]
}

const languages = new Intl.DisplayNames(['en'], { type: 'language', fallback: 'code' })
const isTranslated = (entry: Pick<Entry, 'language'>) => entry.language !== 'en' && entry.language !== 'unknown'

function titleOf(threads: Thread[]): string {
  const { topic, thing, entries } = threads[0]!
  const { label, building, needsRoom } = TOPICS[topic]
  const rooms = threads.map((thread) => thread.room).filter((room) => room !== null)
  const near = entries.find((entry) => entry.near)?.near
  const guest = entries.findLast((entry) => entry.event?.guest)?.event?.guest
  const type = entries.at(-1)!.event?.type?.replaceAll('_', ' ')

  let place = needsRoom ? 'Room not recorded' : (entries.flatMap((entry) => findAreas(entry.text))[0] ?? 'hotel')
  if (rooms.length > 0) place = `Room${rooms.length > 1 ? 's' : ''} ${join(rooms)}`
  else if (near) place += `, near room ${near}`
  place = place[0]!.toUpperCase() + place.slice(1)
  // A broken aircon belongs to the room. The guest may have been moved.
  if (guest && rooms.length < 2 && !building && topic !== 'aircon') place += `, ${guest}`
  return `${place}: ${topic === 'other' && type ? type : (thing ?? label)}`
}

function actionOf(thread: Thread): string | null {
  const { text } = last(thread)
  if (!isOpen(thread)) return thread.topic === 'deposit' && /\bwaive/i.test(text) ? 'Do not charge a deposit.' : null
  const { cases = [], action } = TOPICS[thread.topic]
  return cases.find(([words]) => words.test(text))?.[1] ?? action
}

function detailOf(entry: Entry, open: boolean, morning: string): string {
  const when = entry.hour === null ? `Log for the ${entry.when}` : `Logged ${entry.when}`
  // Orders for a tool stay in the source, so nothing that reads the handover can pick them up.
  if (isForTool(entry)) return `${when}. The wording is only in the source.`
  const quote = isTranslated(entry) ? `${when}, translated from ${languages.of(entry.language)}: "${entry.text}"` : `${when}: "${entry.quote}"`
  return [quote, open && whichWeekday(entry, morning), open && entry.morning < morning && 'No update since.'].filter(Boolean).join(' ')
}

function writeItem(threads: Thread[], state: State, entries: Entry[], morning: string) {
  // Newest first, so the item speaks about the latest word on the matter.
  const sorted = threads.toSorted((a, b) => entries.indexOf(last(b)) - entries.indexOf(last(a)))
  const main = sorted[0]!
  const latest = [...new Set(sorted.map(last))]
  const flags = findFlags(sorted, entries, morning)

  const title = titleOf(threads)
  const action = actionOf(main)
  const detail = latest.map((entry) => detailOf(entry, isOpen(main), morning)).join(' ')
  const flagTexts = flags.map((flag) => flag.text)
  const used = new Set([...threads.flatMap((thread) => thread.entries.map((entry) => entry.id)), ...flags.flatMap((flag) => flag.refs ?? [])])
  const { priority, rank, reason } = prioritise(main, morning)
  const item: Item = {
    id: `${main.topic}-${main.entries[0]!.id}`,
    title,
    action,
    detail,
    flags: flagTexts,
    text: [`${title}.`, action, detail, flagTexts.length > 0 && `Check: ${flagTexts.join(' ')}`].filter(Boolean).join(' '),
    priority,
    reason,
    state,
    refs: entries.filter((entry) => used.has(entry.id)).map((entry) => entry.id),
  }
  return { item, order: rank + (latest[0]!.morning === morning ? 0 : 0.5) }
}

/** Closed matters from earlier nights are history. Keep one more morning those that people were waiting for. */
function isWorthShowing(thread: Thread, state: State, morning: string): boolean {
  if (state !== 'resolved_earlier') return true
  return thread.entries.some((entry) => entry.open) && last(thread).morning === addDays(morning, -1)
}

export async function buildHandover(request: HandoverRequest, ask: Ask | null, log: Log): Promise<Handover> {
  const { events, proseText, morningDate } = request
  const hotel = { id: request.hotel.id, name: request.hotel.name }
  if (events.length === 0 && proseText.trim() === '') {
    log('empty_feed', {}, 'warn')
    return { morningDate, hotel, items: [], sources: {}, leftOut: [], warnings: ['No input received; verify the feed.'] }
  }

  const { entries, leftOut, warnings, missingNights, nothingLogged } = await readEntries(request, ask, log)
  if (nothingLogged) warnings.push('Nothing was logged up to this morning; verify the feed.')
  for (const night of missingNights) {
    const effect = night === morningDate ? 'Verify the feed: the items below are from earlier nights.' : 'Items may have changed that night.'
    warnings.push(`Nothing was logged for the ${nightLabel(night)}. ${effect}`)
  }

  // Rooms with the same latest entry are one job. So are all passports, they wait for the same scanner.
  const threads = linkThreads(entries)
  const jobs = Map.groupBy(threads, (thread) => {
    const state = stateOf(thread, morningDate)
    return thread.topic === 'passport' ? `passport ${state}` : `${last(thread).id} ${thread.topic} ${state}`
  })
  const items = [...jobs.values()]
    .map((job) => ({ job, state: stateOf(job[0]!, morningDate) }))
    .filter(({ job, state }) => isWorthShowing(job[0]!, state, morningDate))
    .map(({ job, state }) => writeItem(job, state, entries, morningDate))
    .sort((a, b) => a.order - b.order)
    .map(({ item }) => item)

  const flagged = items.filter((item) => item.flags.length > 0).length
  if (flagged > 0) warnings.push(`${flagged} of ${items.length} items rest on incomplete or conflicting records. Read the "Check" lines on them.`)

  const shown = new Set(items.flatMap((item) => item.refs))
  const sources: Record<string, Source> = {}
  for (const { id, quote, when, event, ...entry } of entries.filter((entry) => shown.has(entry.id))) {
    const { room, guest, status } = event ?? {}
    sources[id] = { text: quote, when, room, guest, status, translation: isTranslated(entry) ? entry.text : undefined }
  }

  const handover = { morningDate, hotel, items, sources, leftOut, warnings }
  assertGrounded(handover, request, threads)
  for (const { id, refs, state, priority, reason, flags } of items) log('item', { id, refs, state, priority, reason, flags: flags.length })
  return handover
}

/** The last gate. A handover that fails here is not sent, the caller gets an error instead. */
export function assertGrounded(handover: Handover, request: HandoverRequest, threads: Thread[]): void {
  const originals = new Set(request.events.map((event) => event.description))
  for (const [id, source] of Object.entries(handover.sources)) {
    if (!originals.has(source.text) && !request.proseText.includes(source.text)) throw new Error(`Source ${id} is not in the input`)
  }
  for (const item of handover.items) {
    if (item.refs.length === 0 || item.refs.some((ref) => !handover.sources[ref])) throw new Error(`Item ${item.id} has no source`)
  }
  for (const entry of threads.filter(isOpen).flatMap((thread) => thread.entries)) {
    if (!handover.sources[entry.id]) throw new Error(`Open entry ${entry.id} is missing from the handover`)
  }
}
