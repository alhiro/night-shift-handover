type Level = 'info' | 'warn' | 'error'
export type Log = (event: string, data?: Record<string, unknown>, level?: Level) => void

/** One JSON line per step. Search by requestId, hotelId or morningDate to replay a bad handover. */
export function createLog(base: Record<string, unknown>): Log {
  return (event, data = {}, level = 'info') => {
    console[level](JSON.stringify({ time: new Date().toISOString(), level, event, ...base, ...data }))
  }
}
