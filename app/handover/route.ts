import { handle } from '../../lib/handle.ts'

export const maxDuration = 60

export const POST = (request: Request) => handle(request)
