import { randomUUID } from 'node:crypto'
import { buildHandover } from './handover.ts'
import { InputError, parseRequest } from './input.ts'
import { createLog } from './log.ts'
import type { Ask } from './reader.ts'

/** POST /handover. It lives here, not in the route file, so tests can pass a build step that fails. */
export async function handle(request: Request, ask: Ask | null, build = buildHandover): Promise<Response> {
  const requestId = randomUUID()
  const started = Date.now()
  let log = createLog({ requestId })
  const reply = (status: number, body: object) => Response.json({ ...body, requestId }, { status, headers: { 'x-request-id': requestId } })

  try {
    const input = parseRequest(await request.text())
    log = createLog({ requestId, hotelId: input.hotel.id, morningDate: input.morningDate })
    log('request', { events: input.events.length, proseChars: input.proseText.length })

    const handover = await build(input, ask, log)
    const count = (priority: string) => handover.items.filter((item) => item.priority === priority).length
    log('handover', { act: count('act'), pending: count('pending'), fyi: count('fyi'), warnings: handover.warnings.length, ms: Date.now() - started })
    return reply(200, handover)
  } catch (error) {
    if (error instanceof InputError) {
      log('rejected', { reason: error.message, details: error.details }, 'warn')
      return reply(400, { error: error.message, details: error.details })
    }
    log('failed', { reason: String(error), stack: error instanceof Error ? error.stack : undefined, ms: Date.now() - started }, 'error')
    return reply(500, { error: 'The handover could not be generated.', details: ['Do not treat this as an all clear.'] })
  }
}
