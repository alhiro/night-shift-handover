import { z } from 'zod'
import { offsetMinutes } from './time.ts'

function isTimezone(value: string): boolean {
  try {
    return Math.abs(offsetMinutes(value, Date.now())) <= 14 * 60
  } catch {
    return false
  }
}

// A wrong type is rejected. A missing room, guest, type or status is normal in a real feed,
// so it is let through and flagged on the item instead.
const eventSchema = z.object({
  id: z.string().min(1),
  timestamp: z.iso.datetime({ offset: true, error: 'must be a real ISO timestamp with an offset, like 2026-01-31T23:30:00+08:00' }),
  type: z.string().nullish(),
  room: z.string().nullish(),
  guest: z.string().nullish(),
  description: z.string(),
  status: z.string().nullish(),
})

const requestSchema = z.object({
  hotel: z.object({
    id: z.string().min(1),
    name: z.string().min(1),
    timezone: z.string().refine(isTimezone, 'must be an offset like +08:00 or a zone name like Asia/Singapore'),
  }),
  events: z.array(eventSchema).max(5000),
  proseText: z.string().max(100_000),
  morningDate: z.iso.date({ error: 'must be a real date, YYYY-MM-DD' }),
})

export type HotelEvent = z.infer<typeof eventSchema>
export type HandoverRequest = z.infer<typeof requestSchema>

/** The caller sent something we cannot use. The route turns this into a 4xx. */
export class InputError extends Error {
  details: string[]

  constructor(message: string, details: string[] = []) {
    super(message)
    this.details = details
  }
}

export function parseRequest(body: string): HandoverRequest {
  let json: unknown
  try {
    json = JSON.parse(body)
  } catch {
    throw new InputError('The body is not valid JSON.')
  }

  const result = requestSchema.safeParse(json)
  if (result.success) return result.data

  const details = result.error.issues.slice(0, 20).map((issue) => `${issue.path.join('.') || 'body'}: ${issue.message}`)
  throw new InputError('Some fields are missing or have the wrong type.', details)
}
