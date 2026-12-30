// Does the model understand words the rules do not know? One new sentence per topic, sent to a running service twice.
// A miss is not always wrong ("walk-in" and "check-in" are close), so this prints numbers and does not fail.
//
//   npm run labels -- https://night-shift-handover-lake.vercel.app

import type { Handover } from '../lib/handover.ts'

const base = process.argv[2] ?? 'http://localhost:3000'

const SENTENCES: [label: string, sentence: string][] = [
  ['unpaid bill', 'The minibar of 401 was never settled, she left owing 30 dollars.'],
  ['refund and invoice', '402 asks for a receipt for his dinner.'],
  ['refund and invoice', '404 wants his money back because the pool was closed.'],
  ['no-show or disputed charge', '403 says we billed him for a massage he never had.'],
  ['deposit', 'Never took the 100 dollars security from 422.'],
  ['damage charge', 'Wall in 410 has a hole, the guest admitted it.'],
  ['room safe', 'The vault in 405 jammed, he cannot get his watch out.'],
  ['safety', 'The pool fence is loose, a child could fall in.'],
  ['guest unwell', '409 threw up twice, I brought water.'],
  ['noise complaint', '406 swears his neighbours were singing until 4.'],
  ['room key', '407 cannot get in, his card stopped working.'],
  ['lost property', 'The lady in 408 left her phone charger, we have it at the desk.'],
  ['booking name mismatch', 'Booking says Lee, ID says Li, room 411.'],
  ['room looks unused', '412 was empty for two days, the system still says in-house.'],
  ['parcel', 'DHL dropped a box for 413, it is behind the desk.'],
  ['wifi', '414 cannot get online since midnight.'],
  ['guest note', 'The guest of 415 gave me a letter for the manager.'],
  ['breakfast or food complaint', 'Eggs were cold this morning, said 416.'],
  ['aircon', '417 is boiling hot, the cooling does nothing.'],
  ['water leak', 'Water on the floor of 418, it comes from above.'],
  ['check-in', '419 arrived at 3, all fine.'],
  ['check-out', '420 wants to stay until 2 pm on the last day.'],
  ['walk-in', 'Two people without a booking took 421 at 1 am, paid cash.'],
  ['passport reporting', '423: three IDs still have to go to immigration.'],
  ['printer', 'The printer at the desk eats paper.'],
  ['other', 'The florist comes at noon.'],
]

for (const greeting of ['Hi all, first page.', 'Good evening everyone.']) {
  const proseText = `## Night of Mon 2 March\n\n${greeting}\n\n${SENTENCES.map(([, sentence]) => `- ${sentence}`).join('\n')}`
  const body = JSON.stringify({ hotel: { id: 'labels', name: 'Labels', timezone: '+08:00' }, events: [], morningDate: '2026-03-03', proseText })
  const response = await fetch(`${base}/handover`, { method: 'POST', body, headers: { 'content-type': 'application/json' } })
  const { items, warnings }: Handover = await response.json()

  const missed = SENTENCES.flatMap(([label, sentence]) => {
    const item = items.find(({ detail }) => detail.includes(sentence))
    const got = item?.title.split(': ').at(-1) ?? 'left out'
    return got === label ? [] : [`  ${label} became ${got}: ${sentence}`]
  })
  console.log([`${SENTENCES.length - missed.length} of ${SENTENCES.length} right`, ...missed, ...warnings.map((warning) => `  ! ${warning}`)].join('\n'))
}
