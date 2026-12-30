import { unstable_cache } from 'next/cache'
import { claude } from '../../lib/claude.ts'
import { handle } from '../../lib/handle.ts'

export const maxDuration = 60

// The same log text is read once and then remembered for all servers, so a repeated request gives the same handover.
const ask = claude()
const remember = ask && unstable_cache(ask, ['night-log'], { revalidate: 60 * 60 * 24 * 30 })

export const POST = (request: Request) => handle(request, remember)
