import assert from 'node:assert/strict'
import { test } from 'node:test'
import { InputError, parseRequest } from '../lib/input.ts'
import { morningOf, nightLabel, timeLabel } from '../lib/time.ts'

const good = {
  hotel: { id: 'h1', name: 'Test Inn', timezone: '+08:00' },
  events: [{ id: 'a', timestamp: '2026-03-01T23:30:00+08:00', type: 'note', room: null, guest: null, description: 'x', status: 'pending' }],
  proseText: '',
  morningDate: '2026-03-02',
}
const event = good.events[0]
const send = (change: object) => () => parseRequest(JSON.stringify({ ...good, ...change }))

test('accepts a normal request and an empty feed', () => {
  assert.equal(parseRequest(JSON.stringify(good)).events.length, 1)
  assert.equal(send({ events: [] })().events.length, 0)
})

test('rejects malformed JSON and bodies that are not an object', () => {
  assert.throws(() => parseRequest('{"hotel":'), InputError)
  assert.throws(() => parseRequest('[]'), InputError)
  assert.throws(() => parseRequest('null'), InputError)
})

test('rejects dates and timestamps that do not exist', () => {
  for (const morningDate of ['2026-02-30', '2026-13-01', '30-05-2026', '2026-5-3', '', 20260302]) {
    assert.throws(send({ morningDate }), InputError, String(morningDate))
  }
  for (const timestamp of ['yesterday', '2026-02-30T23:00:00+08:00', '2026-03-01T25:00:00+08:00', '2026-03-01T23:00:00', '', 5]) {
    assert.throws(send({ events: [{ ...event, timestamp }] }), InputError, String(timestamp))
  }
})

test('rejects wrong field types and says where', () => {
  assert.throws(send({ events: {} }), InputError)
  assert.throws(send({ proseText: null }), InputError)
  assert.throws(send({ proseText: undefined }), InputError)
  for (const timezone of ['Mars/Base', '+99:00', '8', '']) assert.throws(send({ hotel: { ...good.hotel, timezone } }), InputError, timezone)
  assert.throws(send({ events: [{ ...event, room: 204 }] }), (error: InputError) => error.details[0]!.startsWith('events.0.room'))
})

test('lets incomplete events through, they are flagged later', () => {
  assert.equal(send({ events: [{ id: 'a', timestamp: event!.timestamp, description: 'no type, room or status' }] })().events.length, 1)
})

test('puts an entry on the right morning, in the hotel timezone', () => {
  const at = (iso: string) => Date.parse(iso)
  assert.equal(morningOf(at('2026-03-01T23:30:00+08:00'), '+08:00'), '2026-03-02')
  assert.equal(morningOf(at('2026-03-02T07:00:00+08:00'), '+08:00'), '2026-03-02')
  assert.equal(morningOf(at('2026-03-02T07:00:01+08:00'), '+08:00'), '2026-03-03')
  assert.equal(morningOf(at('2026-03-01T16:30:00Z'), '+08:00'), '2026-03-02')
  assert.equal(morningOf(at('2026-03-02T03:00:00Z'), '-05:00'), '2026-03-02')
  assert.equal(morningOf(at('2026-03-01T16:30:00Z'), 'Asia/Singapore'), '2026-03-02')
  assert.equal(timeLabel(at('2026-03-01T16:30:00Z'), '+08:00'), 'Mon 2 Mar 00:30')
  assert.equal(nightLabel('2026-03-02'), 'night of Sun 1 to Mon 2 Mar')
  assert.equal(nightLabel('2026-03-01'), 'night of Sat 28 Feb to Sun 1 Mar')
})
