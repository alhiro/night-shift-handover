import type { Entry } from './entries.ts'
import { findAreas, findThing, LEAVING, shareWord, TOPICS, type Topic } from './topics.ts'

export type Priority = 'act' | 'pending' | 'fyi'
export type State = 'still_open' | 'newly_resolved' | 'new_tonight' | 'resolved_earlier'

/** One matter in one room, followed across nights. */
export interface Thread {
  topic: Topic
  thing: string | null
  room: string | null
  entries: Entry[]
}

export const last = (thread: Thread) => thread.entries.at(-1)!
export const isOpen = (thread: Thread) => last(thread).open

/** We have no word for what this is about. */
const isVague = (entry: Entry) => entry.topic === 'other' || (entry.topic === 'equipment' && !findThing(entry.topic, entry.text))

function sameMatter(thread: Thread, entry: Entry, room: string | null): boolean {
  if (thread.topic !== entry.topic || thread.thing !== findThing(entry.topic, entry.text)) return false
  // Being in the same room is then not enough. Two items are better than a wrong merge that hides one of them.
  if (isVague(entry) && !thread.entries.some((earlier) => shareWord(earlier.text, entry.text))) return false
  if (room || thread.room) return room === thread.room
  if (isVague(entry)) return true
  const guest = entry.event?.guest
  if (guest && thread.entries.some((earlier) => earlier.event?.guest === guest)) return true
  // With no room and no guest, only link things that belong to the building, in the same place.
  if (!TOPICS[entry.topic].building) return false
  const near = thread.entries.find((earlier) => earlier.near)?.near
  if (near && entry.near) return near === entry.near
  const places = findAreas(entry.text)
  const known = thread.entries.flatMap((earlier) => findAreas(earlier.text))
  return places.length === 0 || known.length === 0 || places.some((a) => known.some((b) => a.includes(b) || b.includes(a)))
}

const REPAIRS: Topic[] = ['aircon', 'leak', 'wifi', 'roomSafe', 'equipment']
const REPAIRED = /\b(fixed|repaired|replaced|working again|plumber|electrician|technician|engineer|maintenance|vendor)\b/i

/** "501 is fixed now" does not say what was fixed. That is only clear when the room has one open repair. */
function onlyOpenRepair(threads: Thread[], entry: Entry, room: string | null): Thread | undefined {
  if (!isVague(entry) || !room || !REPAIRED.test(entry.text)) return undefined
  const repairs = threads.filter((thread) => thread.room === room && isOpen(thread) && REPAIRS.includes(thread.topic))
  return repairs.length === 1 ? repairs[0] : undefined
}

/** Links entries (oldest first) into threads. */
export function linkThreads(entries: Entry[]): Thread[] {
  const threads: Thread[] = []
  for (const entry of entries) {
    // An entry about several rooms is followed per room, so each room can be closed on its own.
    for (const room of entry.rooms.length > 0 ? entry.rooms : [null]) {
      const candidates = threads.filter((thread) => sameMatter(thread, entry, room))
      // A closed matter only comes back when something is wrong again. A second smooth check-in is a new one.
      const thread = candidates.findLast(isOpen) ?? (entry.open ? candidates.at(-1) : undefined) ?? onlyOpenRepair(threads, entry, room)
      if (thread) thread.entries.push(entry)
      else threads.push({ topic: entry.topic, thing: findThing(entry.topic, entry.text), room, entries: [entry] })
    }
  }
  return threads
}

/** Compares how the matter stood at the previous handover with how it stands now. */
export function stateOf(thread: Thread, morning: string): State {
  const before = thread.entries.findLast((entry) => entry.morning < morning)
  if (!before) return 'new_tonight'
  if (before.open) return isOpen(thread) ? 'still_open' : 'newly_resolved'
  return isOpen(thread) ? 'new_tonight' : 'resolved_earlier'
}

const URGENT = /\b(urgent\w*|asap|as soon as possible|first thing|immediately|right away|(call|needs?|please|must)\b.*\b(this morning|today))\b|尽快|紧急|\bsegera\b/i
// A clock time between the handover and noon, such as "taxi at 08:30".
const LATER_THIS_MORNING = /\b(0?[7-9]|1[01])(:\d{2} ?(am)?|(\.\d{2})? ?am)\b/i
const MONEY: Topic[] = ['deposit', 'refundOrInvoice', 'charge', 'damageCharge', 'unpaidBill']

/** An open matter is "act" or "pending", a closed one is "fyi". The rank sorts the list, most serious first. */
export function prioritise(thread: Thread, morning: string): { priority: Priority; rank: number; reason: string } {
  const { topic } = thread
  const { text } = last(thread)
  const act = (rank: number, reason: string) => ({ priority: 'act' as const, rank, reason })

  if (!isOpen(thread)) return { priority: 'fyi', rank: 20, reason: 'Nothing left to do.' }
  // Anyone can write these, so the words in them must not raise the priority.
  if (topic === 'guestNote') return { priority: 'pending', rank: 10, reason: 'Written by a guest, so a person has to decide.' }
  if (topic === 'noteToAi') return { priority: 'pending', rank: 10, reason: 'Written for a tool, so a person has to look at it.' }
  if (topic === 'safety') return act(0, 'Safety comes first.')
  if (LEAVING.test(text)) {
    return MONEY.includes(topic) ? act(3, 'Money is not settled and the guest is leaving or has left.') : act(1, 'It affects a guest who is about to leave.')
  }
  if (topic === 'medical' && last(thread).morning === morning) return act(2, 'A guest was unwell on the last shift.')
  if (topic === 'leak') return act(2, 'Water damage gets worse while it waits.')
  if (topic === 'passport') return act(4, 'Legal reporting is outstanding.')
  if (topic === 'occupancy') return act(5, 'The system and what staff saw do not agree.')
  if (URGENT.test(text)) return act(5, 'The log asks for this first.')
  if (LATER_THIS_MORNING.test(text) && last(thread).morning === morning) return act(5, 'It has a time later this morning.')
  return { priority: 'pending', rank: 10, reason: 'Open, but nothing in the log makes it urgent this morning.' }
}
