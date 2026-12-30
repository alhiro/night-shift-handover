import assert from 'node:assert/strict'
import { afterEach, mock, test } from 'node:test'
import { claude } from '../lib/claude.ts'

afterEach(() => {
  mock.restoreAll()
  delete process.env.ANTHROPIC_API_KEY
})

test('works without a key by saying there is no model', () => {
  delete process.env.ANTHROPIC_API_KEY
  assert.equal(claude(), null)
})

test('returns the text answer, also when the model thinks first', async () => {
  process.env.ANTHROPIC_API_KEY = 'test-key'
  const content = [{ type: 'thinking', thinking: '' }, { type: 'text', text: '{"entries":[]}' }]
  const fetched = mock.method(globalThis, 'fetch', async () => Response.json({ content }))
  assert.equal(await claude()!('rules', 'log', { type: 'object' }), '{"entries":[]}')
  const body = JSON.parse(String((fetched.mock.calls[0]!.arguments as unknown as [string, RequestInit])[1].body))
  assert.equal(body.system, 'rules')
  assert.deepEqual(body.messages, [{ role: 'user', content: 'log' }])
})

test('reports a refused call with its status and never with the key', async () => {
  process.env.ANTHROPIC_API_KEY = 'test-key'
  mock.method(globalThis, 'fetch', async () => new Response('credit balance is too low', { status: 400 }))
  await assert.rejects(claude()!('', '', {}), (error: Error) => /400: credit balance/.test(error.message) && !error.message.includes('test-key'))
})
