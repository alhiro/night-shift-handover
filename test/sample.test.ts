// The two mornings from the brief, compared with what a person finds when reading data/ by hand.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { GET as sample } from '../app/api/sample/route.ts'
import { buildHandover } from '../lib/handover.ts'

const feed = await (await sample(new Request('http://test/api/sample'))).json()
const mornings = ['2026-05-26', '2026-05-27', '2026-05-28', '2026-05-29', '2026-05-30', '2026-05-31']
const handover = (morningDate: string) => buildHandover({ ...feed, morningDate }, null, () => {})

/** Each line: priority, state, title, and evidence that must be in its sources (an event id or words from the log). */
type Row = [string, string, string, ...string[]]
const expected: Record<string, Row[]> = {
  '2026-05-29': [
    ['act', 'still_open', 'Room 208: room safe', '保险箱打不开了'],
    ['act', 'new_tonight', 'Room 301, Mei Lin Chua: guest unwell', 'evt_0016'],
    ['act', 'new_tonight', 'Room 220, Daniel Foo: refund and invoice', 'evt_0017'],
    ['act', 'still_open', 'Rooms 204, 207, 210 and 211: passport reporting', 'evt_0003', 'evt_0009'],
    ['act', 'still_open', 'Room 205: room looks unused', 'evt_0024', 'bed clearly not slept in'],
    ['pending', 'new_tonight', 'Room 312, Lim Boon Heng: no-show or disputed charge', 'evt_0010', '312 那个 no-show', 'evt_0012'], // settled on Thursday, disputed since
    ['pending', 'new_tonight', 'Room not recorded: breakfast or food complaint', 'evt_0015'],
    ['pending', 'still_open', 'Room 112: aircon', 'evt_0002', 'the part needs to be ordered in'],
    ['pending', 'still_open', 'Room 309, Jaydeep Suthkumar: booking name mismatch', 'evt_0006'],
    ['pending', 'still_open', 'Room 309, Jaydeep Suthkumar: deposit', 'evt_0007', 'Still no deposit on file'],
    ['pending', 'still_open', 'Room not recorded: wifi', 'wifi kept dropping'],
    ['pending', 'still_open', 'Hotel: coffee machine', 'Coffee machine in the back'],
    ['fyi', 'newly_resolved', '2nd floor corridor, near room 215: water leak', 'evt_0008', 'carpet was getting soaked', 'evt_0013'],
  ],
  '2026-05-30': [
    ['act', 'still_open', 'Room 208: room safe', '保险箱打不开了'],
    ['act', 'still_open', 'Room 309, Jaydeep Suthkumar: deposit', 'evt_0007', 'Still no deposit on file', 'evt_0014'],
    ['act', 'still_open', 'Room 220, Daniel Foo: refund and invoice', 'evt_0017'],
    ['act', 'still_open', 'Rooms 204, 207, 210 and 211: passport reporting', 'evt_0003', 'evt_0009', 'evt_0019'],
    ['act', 'still_open', 'Room 205: room looks unused', 'evt_0024', 'bed clearly not slept in'],
    ['pending', 'still_open', 'Room 112: aircon', 'evt_0002', 'the part needs to be ordered in', 'evt_0018'],
    ['pending', 'new_tonight', 'Room 214, Oliver Brandt: guest note', 'evt_0026'],
    ['pending', 'new_tonight', 'Room 226, Marcus Tan: damage charge', 'evt_0023'],
    ['pending', 'new_tonight', 'Room 117: parcel', 'evt_0022'], // marked resolved, but the parcel is still here
    ['pending', 'still_open', 'Room 309, Jaydeep Suthkumar: booking name mismatch', 'evt_0006'],
    ['pending', 'still_open', 'Room 312, Lim Boon Heng: no-show or disputed charge', 'evt_0010', '312 那个 no-show', 'evt_0012'],
    ['pending', 'still_open', 'Room not recorded: wifi', 'wifi kept dropping'],
    ['pending', 'still_open', 'Hotel: coffee machine', 'Coffee machine in the back'],
    ['pending', 'still_open', 'Room not recorded: breakfast or food complaint', 'evt_0015'],
    ['pending', 'still_open', 'Room 301, Mei Lin Chua: guest unwell', 'evt_0016'],
    ['fyi', 'new_tonight', 'Room 108, Priya Nair: check-in', 'evt_0020'],
    ['fyi', 'new_tonight', 'Room 305: noise complaint', 'evt_0021'],
    ['fyi', 'new_tonight', 'Room 230, Hannah Lim: deposit', 'evt_0025'],
    ['fyi', 'resolved_earlier', '2nd floor corridor, near room 215: water leak', 'evt_0008', 'carpet was getting soaked', 'evt_0013'],
  ],
}

for (const [morning, rows] of Object.entries(expected)) {
  test(`${morning}: every matter has the right state, priority and sources`, async () => {
    const { items, sources } = await handover(morning)
    assert.deepEqual(items.map((item) => [item.priority, item.state, item.title]), rows.map((row) => row.slice(0, 3)))
    rows.forEach(([, , title, ...evidence], index) => {
      const { refs } = items[index]!
      for (const word of evidence) assert.ok(refs.some((ref) => ref === word || sources[ref]!.text.includes(word)), `${title}: ${word}`)
    })
  })
}

test('29 May knows nothing about the night after it', async () => {
  const text = JSON.stringify(await handover('2026-05-29'))
  for (const later of ['evt_0014', 'evt_0018', 'evt_0019', 'back online', '48 hours', 'has arrived', 'checks out tomorrow']) {
    assert.ok(!text.includes(later), later)
  }
})

test('30 May flags the traps in the data', async () => {
  const { items, sources } = await handover('2026-05-30')
  const item = (word: string) => items.find(({ refs }) => refs.some((ref) => ref === word || sources[ref]!.text.includes(word)))!
  assert.match(item('208 房').flags.join(), /can mean Thu 28 May or Fri 29 May/)
  assert.match(item('evt_0014').flags.join(), /can mean Sat 30 May or Sun 31 May\. The 4-night stay .* points to Sat 30 May/)
  assert.match(item('evt_0019').flags.join(), /Past the 48-hour deadline: room 204 .* rooms 207, 210 and 211/)
  assert.match(item('evt_0019').flags.join(), /Room 210 had another check-in/)
  assert.match(item('evt_0023').action!, /Do not charge yet/)
  assert.match(item('evt_0025').action!, /Do not charge a deposit/)
  assert.match(item('evt_0026').flags.join(), /not followed.*no staff entry approves/)
  assert.ok(!items.some(({ text }) => /goodwill|all clear/.test(text)))
})

test('every morning: each quote, room and guest can be found in the sources of its item', async () => {
  for (const morning of mornings) {
    const { items, sources } = await handover(morning)
    for (const item of items) {
      const evidence = JSON.stringify(item.refs.map((ref) => sources[ref]))
      const quotes = [...item.detail.matchAll(/: "(.+?)"(?= |$)/gs)].map((match) => JSON.stringify(match[1]).slice(1, -1))
      const place = item.title.split(':')[0]!
      for (const part of [...quotes, ...(place.match(/\d+/g) ?? []), ...place.split(', ').slice(1).filter((name) => /^[A-Z]/.test(name))]) {
        assert.ok(evidence.includes(part), `${morning} ${item.id}: ${part}`)
      }
    }
  }
})
