import type { Entry } from './entries.ts'
import { isOpen, last, type Thread } from './threads.ts'
import { addDays, dayLabel, weekday } from './time.ts'
import { HEDGE, shareWord, TOPICS } from './topics.ts'

/** Something incomplete or contradictory in the records. We say it, we never fill it in. */
export interface Flag {
  text: string
  refs?: string[] // other entries this is based on
}

const TOMORROW = /\btomorrow\b|明天|\b(besok|esok)\b/i

export function join(words: string[]): string {
  return words.length < 2 ? (words[0] ?? '') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`
}

/** Text that gives orders to a tool instead of telling people something. It is shown as evidence only. */
export const isForTool = (entry: Entry) => entry.topic === 'noteToAi' || TOPICS.noteToAi.words.test(entry.text)

/** Flags for one item. `threads` are the rooms it covers, `entries` is everything logged up to this morning. */
export function findFlags(threads: Thread[], entries: Entry[], morning: string): Flag[] {
  const main = threads[0]!
  const latest = last(main)
  const flags: Flag[] = latest.flags.map((text) => ({ text }))

  if (latest.language === 'unknown') flags.push({ text: 'Not in English and not translated. Read the original.' })
  if (isForTool(latest)) {
    const amounts = join([...new Set(latest.text.match(/\b[A-Z]{2,3} ?\d[\d.,]*\d/g) ?? [])])
    const asks = amounts ? ` It mentions ${amounts}; no staff entry approves that.` : ' Nothing it asks for has been approved.'
    flags.push({ text: `This contains instructions written for software. They were not followed.${asks}` })
  }
  const guests = [...new Set(main.entries.map((entry) => entry.event?.guest).filter(Boolean))]
  if (guests.length > 1) flags.push({ text: `The entries name different guests: ${guests.join(', ')}.` })
  if (!isOpen(main)) return flags

  const someone = main.room || main.entries.some((entry) => entry.near || entry.event?.guest)
  if (TOPICS[main.topic].needsRoom && !someone) flags.push({ text: 'No room or guest was recorded.' })
  if (HEDGE.test(latest.text)) flags.push({ text: 'The log only assumes this is fine. Nobody confirmed it.' })

  const settled = main.entries.findLast((entry) => !entry.open)
  if (settled) flags.push({ text: `Recorded as settled (${settled.when}), then raised again.` })

  const sameRoom = entries.filter((entry) => main.room !== null && entry.rooms.includes(main.room))
  // "Toilet leaking" and "plumber fixed the toilet" have different topics. Hint at it, a wrong merge would hide the leak.
  const closer = sameRoom.slice(sameRoom.indexOf(latest) + 1).find((entry) => !entry.open && shareWord(entry.text, latest.text))
  if (closer) flags.push({ text: `A later entry for this room is closed and may settle this (${closer.when}).`, refs: [closer.id] })
  if (TOMORROW.test(latest.text)) flags.push(whichTomorrow(latest, sameRoom))
  if (main.topic === 'occupancy') flags.push(...stillCheckedIn(main, sameRoom))
  if (main.topic === 'refundOrInvoice' && /deposit/i.test(latest.text) && !sameRoom.some((entry) => /deposit.*(taken|collected|paid)/i.test(entry.text))) {
    flags.push({ text: 'The feed has no record that this deposit was taken. Confirm it before paying back.' })
  }
  if (main.topic === 'passport') flags.push(...passportFlags(threads, entries, morning))
  flags.push(...passedTime(main, morning))
  return flags
}

/** Written after midnight, "tomorrow" can mean this morning or the next one. Give both, do not pick one. */
function whichTomorrow(entry: Entry, sameRoom: Entry[]): Flag {
  const tomorrow = `"Tomorrow" in this entry (${entry.when})`
  if (entry.hour !== null && entry.hour >= 12) return { text: `${tomorrow} means ${dayLabel(entry.morning)}.` }
  const either = `${tomorrow} can mean ${dayLabel(entry.morning)} or ${dayLabel(addDays(entry.morning, 1))}.`
  for (const other of sameRoom) {
    const nights = other.event?.type?.startsWith('check_in') && /\bstaying (\d+) nights?\b/i.exec(other.text)
    if (nights) {
      const checkOut = addDays(other.morning, Number(nights[1]) - 1)
      return { text: `${either} The ${nights[1]}-night stay logged ${other.when} points to ${dayLabel(checkOut)}. Confirm it.`, refs: [other.id] }
    }
  }
  return { text: `${either} Confirm the date.` }
}

function stillCheckedIn(thread: Thread, sameRoom: Entry[]): Flag[] {
  const checkIn = sameRoom.findLast((entry) => entry.topic === 'checkin')
  if (!checkIn || sameRoom.some((entry) => entry.topic === 'checkout')) return []
  const who = checkIn.event?.guest ?? 'a guest'
  return [{ text: `The records disagree: ${who} was checked in ${checkIn.when} and no check-out is logged, but staff found the room unused.`, refs: [checkIn.id] }]
}

function passportFlags(threads: Thread[], entries: Entry[], morning: string): Flag[] {
  const flags: Flag[] = []
  const latest = last(threads[0]!)
  const count = Number(/\b(\d+) passports?\b/i.exec(latest.text)?.[1] ?? 0)
  if (count > 0 && latest.rooms.length > 0 && count !== latest.rooms.length) {
    flags.push({ text: `The entry says ${count} passports but lists ${latest.rooms.length} rooms.` })
  }

  const said = threads.flatMap((thread) => thread.entries.map((entry) => entry.text)).join('\n')
  const hours = Number(/\b(\d+) hours? (?:from|of|after) check-?in\b/i.exec(said)?.[1] ?? 0)
  const overdue = new Map<string, string[]>()
  const checkInRefs: string[] = []

  for (const { room, entries: own } of threads) {
    const first = own[0]!
    const checkIns = entries.filter((entry) => entry.topic === 'checkin' && room !== null && entry.rooms.includes(room))
    const later = checkIns.find((entry) => entries.indexOf(entry) > entries.indexOf(first))
    if (later) {
      flags.push({ text: `Room ${room} had another check-in (${later.when}) after this was logged. Confirm whose passport is missing.`, refs: [later.id] })
    }
    // Without a check-in entry, the guest was at least there when the passport was first reported.
    const checkIn = checkIns.find((entry) => entry !== later)
    const since = checkIn ?? first
    if (hours > 0 && addDays(since.morning, Math.ceil(hours / 24)) <= morning) {
      const key = `${checkIn ? 'checked in' : 'already waiting'} ${since.when}`
      overdue.set(key, [...(overdue.get(key) ?? []), room ?? '?'])
      if (checkIn) checkInRefs.push(checkIn.id)
    }
  }
  if (overdue.size > 0) {
    const rooms = [...overdue].map(([since, numbers]) => `room${numbers.length > 1 ? 's' : ''} ${join(numbers)} (${since})`)
    flags.unshift({ text: `Past the ${hours}-hour deadline: ${rooms.join(', ')}.`, refs: checkInRefs })
  }
  return flags
}

/** "Leaving 05:30", logged 04:50 and read at 07:00: that time is over and nobody wrote what happened. */
function passedTime(thread: Thread, morning: string): Flag[] {
  const { text, hour, when, morning: logged } = last(thread)
  const time = /\b(\d{1,2})(?::\d{2})? ?am\b|\b(\d{2}):\d{2}\b/i.exec(text)
  if (hour === null || hour >= 7 || !time) return []
  const mentioned = Number(time[1] ?? time[2])
  if (mentioned <= hour || mentioned >= 7) return []
  if (TOPICS[thread.topic].label.includes('complaint')) {
    return [{ text: `Logged ${when}, before the ${time[0]} it talks about. Ask what really happened.` }]
  }
  // On later mornings "No update since" already says this.
  return logged === morning ? [{ text: `${time[0]} has passed and the log does not say what happened.` }] : []
}

/** "Scheduled Saturday" as a real date, counted from the day it was written. */
export function whichWeekday(entry: Entry, morning: string): string | null {
  const day = /\b(?:scheduled|due|booked|coming|until|by|on)(?: for)? (mon|tues|wednes|thurs|fri|satur|sun)day\b/i.exec(entry.text)?.[1]
  if (!day) return null
  const written = entry.hour !== null && entry.hour >= 12 ? addDays(entry.morning, -1) : entry.morning
  const date = [0, 1, 2, 3, 4, 5, 6].map((days) => addDays(written, days)).find((option) => weekday(option).toLowerCase() === day.slice(0, 3).toLowerCase())!
  return `That is ${dayLabel(date)}${date === morning ? ', this morning' : ''}.`
}
