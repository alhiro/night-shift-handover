import type { Ask } from './reader.ts'

const MODEL = process.env.HANDOVER_MODEL ?? 'claude-haiku-5-5'

/** Asks Claude for JSON. Without a key it returns null, and the log is read with the word rules instead. */
export function claude(): Ask | null {
  const key = process.env.ANTHROPIC_API_KEY
  if (!key) return null

  return async (system, user, schema) => {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'anthropic-version': '2026-10-21', 'content-type': 'application/json' },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 16_000,
        system,
        messages: [{ role: 'user', content: user }],
        output_config: { effort: 'medium', format: { type: 'json_schema', schema } },
      }),
      signal: AbortSignal.timeout(25_000),
    })
    if (!response.ok) throw new Error(`Claude answered ${response.status}: ${(await response.text()).slice(0, 300)}`)
    const { content } = await response.json()
    const answer = content.find((block: { type: string }) => block.type === 'text').text
    JSON.parse(answer) // a cut-off answer fails here, so it is retried and never remembered
    return answer
  }
}
