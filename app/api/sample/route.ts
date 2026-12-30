import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { HotelEvent } from '../../../lib/input.ts'
import { morningOf } from '../../../lib/time.ts'

/** The sample feed from the brief as a ready request body. Add ?morning=YYYY-MM-DD for another day. */
export async function GET(request: Request): Promise<Response> {
  const folder = join(process.cwd(), 'data')
  const { hotel, events } = JSON.parse(await readFile(join(folder, 'events.json'), 'utf8'))
  const proseText = await readFile(join(folder, 'night-logs.md'), 'utf8')
  const newest = events.map((event: HotelEvent) => morningOf(Date.parse(event.timestamp), hotel.timezone)).sort().at(-1)
  const morningDate = new URL(request.url).searchParams.get('morning') ?? newest
  return Response.json({ hotel, events, proseText, morningDate })
}
