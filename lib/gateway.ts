import type { Ask } from './reader.ts'

const URL = 'https://ai-gateway.vercel.sh/v1/chat/completions'
export const MODEL = process.env.HANDOVER_MODEL ?? 'anthropic/claude-haiku-5.5'

/** Vercel AI Gateway. On Vercel every request carries a short-lived token, so there is no API key to store. */
export function gateway(headers: Headers): Ask | null {
  const token = process.env.AI_GATEWAY_API_KEY ?? headers.get('x-vercel-oidc-token') ?? process.env.VERCEL_OIDC_TOKEN
  if (!token) return null

  return async (system, user, schema) => {
    const response = await fetch(URL, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        model: MODEL,
        temperature: 0,
        max_tokens: 8000,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        response_format: { type: 'json_schema', json_schema: { name: 'night_log', strict: true, schema } },
      }),
      signal: AbortSignal.timeout(20_000),
    })
    if (!response.ok) throw new Error(`The gateway answered ${response.status}: ${(await response.text()).slice(0, 300)}`)
    const data = await response.json()
    return data.choices[0].message.content
  }
}
