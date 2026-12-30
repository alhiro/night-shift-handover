import { buildHandover } from '../lib/handover.ts'
import type { HotelEvent } from '../lib/input.ts'
import type { Ask } from '../lib/reader.ts'

export const hotel = { id: 'test-inn', name: 'Test Inn', timezone: '+08:00' }

let count = 0
/** A made-up event. `at` is "02 23:30" for 2 March 23:30. */
export function event(at: string, description: string, rest: Partial<HotelEvent> = {}): HotelEvent {
  const [day, time] = at.split(' ')
  return { id: `e${++count}`, timestamp: `2026-03-${day}T${time}:00+08:00`, type: 'note', room: null, guest: null, status: 'unresolved', description, ...rest }
}

export async function run(day: string, events: HotelEvent[], proseText = '', ask: Ask | null = null) {
  const handover = await buildHandover({ hotel, events, proseText, morningDate: `2026-03-${day}` }, ask, () => {})
  const brief = handover.items.map((item) => `${item.priority} ${item.state} ${item.title}`)
  return { ...handover, brief }
}
