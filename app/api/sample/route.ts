import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { splitLog } from '../../../lib/entries.ts'
import type { HotelEvent } from '../../../lib/input.ts'
import { morningOf } from '../../../lib/time.ts'

/** The sample feed from the brief, ready to post to /handover, plus the mornings it covers. */
export async function GET(): Promise<Response> {
  const folder = join(process.cwd(), 'data')
  const { hotel, events } = JSON.parse(await readFile(join(folder, 'events.json'), 'utf8'))
  const proseText = await readFile(join(folder, 'night-logs.md'), 'utf8')

  const fromEvents = events.map((event: HotelEvent) => morningOf(Date.parse(event.timestamp), hotel.timezone))
  const newest = fromEvents.toSorted().at(-1)
  const fromLog = splitLog(proseText, newest).nights.map((night) => night.morning)
  const mornings = [...new Set([...fromEvents, ...fromLog])].sort()
  return Response.json({ hotel, events, proseText, mornings })
}
