import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { mock, test } from 'node:test'
import { GET as sample } from '../app/api/sample/route.ts'
import { handle } from '../lib/handle.ts'
import { event, hotel } from './helpers.ts'

const post = (body: string, build?: Parameters<typeof handle>[2]) => handle(new Request('http://test/handover', { method: 'POST', body }), null, build)
const good = JSON.stringify({ hotel, events: [event('03 01:00', 'TV in 701 is broken.')], proseText: '', morningDate: '2026-03-03' })

// Collect the log lines instead of printing them.
const lines: Record<string, unknown>[] = []
for (const level of ['info', 'warn', 'error'] as const) mock.method(console, level, (line: string) => void lines.push(JSON.parse(line)))

test('answers a normal request with items, sources and warnings', async () => {
  const response = await post(good)
  const body = await response.json()
  assert.equal(response.status, 200)
  assert.equal(body.morningDate, '2026-03-03')
  assert.deepEqual(Object.keys(body.sources), body.items[0].refs)
  for (const field of ['text', 'priority', 'state', 'refs']) assert.ok(body.items[0][field], field)
})

test('the sample is a request body that works as it is', async () => {
  const body = await (await sample(new Request('http://test/api/sample?morning=2026-05-29'))).text()
  const response = await post(body)
  assert.equal(response.status, 200)
  assert.equal((await response.json()).morningDate, '2026-05-29')
})

test('answers bad input with 400 and says what is wrong', async () => {
  for (const body of ['', '{', '[]', JSON.stringify({ hotel }), good.replace('2026-03-03"', '2026-02-31"')]) {
    const response = await post(body)
    const answer = await response.json()
    assert.equal(response.status, 400, body)
    assert.ok(answer.error && !('items' in answer))
  }
})

test('answers a failed generation with 500, never with an empty handover', async () => {
  const response = await post(good, async () => {
    throw new Error('Source x is not in the input')
  })
  const body = await response.json()
  assert.equal(response.status, 500)
  assert.ok(!('items' in body))
  const line = lines.at(-1)!
  assert.equal(line.event, 'failed')
  assert.equal(line.hotelId, hotel.id)
  assert.equal(line.morningDate, '2026-03-03')
  assert.equal(line.requestId, body.requestId)
  assert.match(String(line.reason), /Source x/)
})

test('logs which hotel, which night and why, without guest names or log text', async () => {
  lines.length = 0
  await post(good.replace('"guest":null', '"guest":"Ana Cruz"'))
  const item = lines.find((line) => line.event === 'item')!
  assert.equal(item.state, 'new_tonight')
  assert.ok(item.reason && item.hotelId && item.morningDate)
  assert.ok(!JSON.stringify(lines).includes('Ana Cruz'))
  assert.ok(!JSON.stringify(lines).includes('TV in 701'))
})

test('no room, guest or id from the sample feed is written into the code', async () => {
  const { events } = await (await sample(new Request('http://test/api/sample'))).json()
  const words = events.flatMap(({ id, room, guest }: { id: string; room: string | null; guest: string | null }) => [id, room, guest]).filter(Boolean)
  for (const folder of ['lib', 'app', 'app/handover', 'app/api/sample']) {
    for (const file of readdirSync(folder).filter((name) => /\.tsx?$/.test(name))) {
      const code = readFileSync(`${folder}/${file}`, 'utf8')
      for (const word of new Set<string>(words)) assert.ok(!new RegExp(`\\b${word}\\b`).test(code), `${file} contains ${word}`)
    }
  }
})
