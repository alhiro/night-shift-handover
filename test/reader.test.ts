import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { cache, type Ask } from '../lib/reader.ts'
import { event, run } from './helpers.ts'

beforeEach(() => cache.clear())

type Answer = { block: number; quote: string; status: string; topic: string } & Record<string, unknown>

/** A stand-in for the model that always gives the same answer. */
const answers =
  (...entries: Answer[]): Ask =>
  async () =>
    JSON.stringify({ entries: entries.map((entry) => ({ language: 'en', english: '', rooms: [], proof: '', ...entry })) })
const night = (...lines: string[]) => `## Night of Mon 2 March\n\n${lines.map((line) => `- ${line}`).join('\n')}`

const MALAY = 'Paip di bilik 601 bocor, tetamu sudah pindah ke 602.'
const read = { block: 1, quote: MALAY, language: 'ms', topic: 'leak', rooms: ['601'], status: 'open' }

test('shows a translation and keeps the original as the source', async () => {
  const { items, sources } = await run('03', [], night(MALAY), answers({ ...read, english: 'The pipe in room 601 leaks, the guest already moved to 602.' }))
  assert.match(items[0]!.detail, /translated from Malay: "The pipe in room 601 leaks/)
  assert.equal(sources[items[0]!.refs[0]!]!.text, MALAY)
})

test('refuses a translation that changes a number, and says so', async () => {
  const { items } = await run('03', [], night(MALAY), answers({ ...read, english: 'The pipe in room 610 leaks.' }))
  assert.ok(!items[0]!.text.includes('610'))
  assert.match(items[0]!.text, /Paip di bilik 601/)
  assert.match(items[0]!.flags.join(), /not translated/)
})

test('drops a room the model made up', async () => {
  const { items } = await run('03', [], night('The wifi is down on the upper floors.'), answers({ block: 1, quote: '', topic: 'wifi', status: 'open', rooms: ['999'] }))
  assert.ok(!JSON.stringify(items).includes('999'))
  assert.match(items[0]!.flags.join(), /No room or guest/)
})

test('needs proof from the log before it closes anything', async () => {
  const line = 'Toilet in 603 was blocked, I guess it is fine now.'
  const done = { block: 1, quote: line, topic: 'equipment', rooms: ['603'], status: 'done' }
  for (const proof of ['', 'plumber fixed it', 'it is fine now']) {
    cache.clear()
    const { items } = await run('03', [], night(line), answers({ ...done, proof }))
    assert.equal(items[0]!.priority, 'pending', `proof: "${proof}"`)
  }
  const fixed = 'Toilet in 603 was blocked, plumber cleared it.'
  const { items } = await run('03', [], night(fixed), answers({ ...done, quote: fixed, proof: 'plumber cleared it' }))
  assert.equal(items[0]!.priority, 'fyi')
})

test('does not let the model wave a broken thing through as routine', async () => {
  const line = 'TV in 612 is broken, still waiting for the vendor.'
  const { items } = await run('03', [], night(line), answers({ block: 1, quote: line, topic: 'equipment', rooms: ['612'], status: 'routine' }))
  assert.equal(items[0]!.priority, 'pending')
})

test('a block the model skips or calls chatter still reaches the manager', async () => {
  const log = night('Hi all, quiet night.', 'Water dripping in 604.', 'Smoke smell in 605.')
  const { brief } = await run('03', [], log, answers({ block: 1, quote: '', topic: 'other', status: 'chatter' }, { block: 2, quote: '', topic: 'other', status: 'chatter' }))
  assert.deepEqual(brief, ['act new_tonight Room 605: safety', 'act new_tonight Room 604: water leak'])
})

test('uses a split only when the quotes are real and nothing is left out', async () => {
  const line = 'TV in 606 is broken. Fridge in 607 is broken.'
  const part = (quote: string, room: string) => ({ block: 1, quote, topic: 'equipment', rooms: [room], status: 'open' })
  const split = async (...parts: Answer[]) => {
    cache.clear()
    return (await run('03', [], night(line), answers(...parts))).items.length
  }
  assert.equal(await split(part('TV in 606 is broken.', '606'), part('Fridge in 607 is broken.', '607')), 2)
  assert.equal(await split(part('TV in 606 is broken.', '606'), part('Fridge in 607 exploded.', '607')), 1)
  assert.equal(await split(part('TV in 606', '606'), part('is broken.', '606')), 1)
})

test('falls back to word rules when the model fails twice, with a warning', async () => {
  let calls = 0
  const broken: Ask = async () => {
    calls++
    throw new Error('timeout')
  }
  const { brief, warnings } = await run('03', [], night('No hot water in 608.'), broken)
  assert.equal(calls, 2)
  assert.deepEqual(brief, ['pending new_tonight Room 608: hot water'])
  assert.match(warnings[0]!, /without the language model/)
  assert.equal((await run('03', [], night('No hot water in 609.'), async () => 'not json')).items.length, 1)
})

test('reads the same night once, so repeated requests agree', async () => {
  let calls = 0
  const ask: Ask = async (...input) => {
    calls++
    return answers({ block: 1, quote: '', topic: 'equipment', rooms: ['610'], status: 'open' })(...input)
  }
  const log = night('Door lock of 610 is loose.')
  const [first, second] = [await run('03', [], log, ask), await run('03', [], log, ask)]
  assert.deepEqual(first, second)
  assert.equal(calls, 1)
})

test('keeps the whole description when the model splits a foreign event', async () => {
  const words = 'Lampu kamar 613 mati. Tamu minta pindah kamar.'
  const part = (quote: string, english: string) => ({ block: 1, quote, language: 'id', english, topic: 'equipment', rooms: ['613'], status: 'open' })
  const ask = answers(part('Lampu kamar 613 mati.', 'The lamp in room 613 is off.'), part('Tamu minta pindah kamar.', 'The guest asks for another room.'))
  const { items } = await run('03', [event('03 01:00', words, { room: '613' })], '', ask)
  assert.match(items[0]!.detail, /The lamp in room 613 is off\. The guest asks for another room\./)
})

test('translates events too, but their own status decides', async () => {
  const ask = answers({ block: 1, quote: '', language: 'id', english: 'The lamp in room 611 is off, already replaced.', topic: 'equipment', rooms: ['611'], status: 'done', proof: 'sudah diganti' })
  const { items } = await run('03', [event('03 01:00', 'Lampu kamar 611 mati, sudah diganti teknisi.', { room: '611', status: 'pending' })], '', ask)
  assert.equal(items[0]!.priority, 'pending')
  assert.match(items[0]!.detail, /translated from Indonesian/)
})
