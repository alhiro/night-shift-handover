// Sends one sample morning several times and compares the answers.
// Each run signs the log with another name, so the model has to read it again instead of using what is remembered.
//
//   npm run repeat -- 2026-05-30 5 https://night-shift-handover-lake.vercel.app

import type { Handover } from '../lib/handover.ts'

const [morning = '2026-05-30', runs = '5', base = 'http://localhost:3000'] = process.argv.slice(2)
const randomName = () => Array.from({ length: 7 }, () => 'abcdefghijklmnopqrstuvwxyz'[Math.floor(Math.random() * 26)]).join('')

const feed = await (await fetch(`${base}/api/sample?morning=${morning}`)).json()
let first: string[] = []
let different = 0

for (let run = 1; run <= Number(runs); run++) {
  const started = Date.now()
  const body = JSON.stringify({ ...feed, proseText: `${feed.proseText}\n\nThanks, ${randomName()}.` })
  const response = await fetch(`${base}/handover`, { method: 'POST', body, headers: { 'content-type': 'application/json' } })
  if (!response.ok) throw new Error(`Run ${run} answered ${response.status}: ${await response.text()}`)

  const { items, warnings }: Handover = await response.json()
  const lines = items.map((item) => [item.priority, item.state, item.title, item.action].join(' | '))
  if (run === 1) {
    first = lines
    console.log([...lines, ...warnings].join('\n'))
  }
  const changes = [...lines.filter((line) => !first.includes(line)).map((line) => `+ ${line}`), ...first.filter((line) => !lines.includes(line)).map((line) => `- ${line}`)]
  if (changes.length > 0) different++
  console.log(`run ${run}: ${items.length} items, ${Date.now() - started} ms${changes.length > 0 ? `\n${changes.join('\n')}` : ''}`)
}

console.log(different === 0 ? `All ${runs} runs gave the same items, states, priorities and actions.` : `${different} of ${runs} runs differ from the first.`)
process.exitCode = different === 0 ? 0 : 1
