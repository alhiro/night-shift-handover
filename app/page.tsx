'use client'

import { useCallback, useEffect, useState } from 'react'
import type { Handover, Item, Source } from '../lib/handover.ts'
import type { Priority, State } from '../lib/threads.ts'
import { addDays, dayLabel } from '../lib/time.ts'

const GROUPS: { priority: Priority; title: string; count: string }[] = [
  { priority: 'act', title: 'Act on first', count: 'to act on first' },
  { priority: 'pending', title: 'Pending', count: 'pending' },
  { priority: 'fyi', title: 'For your information', count: 'for your information' },
]
const STATES: Record<State, string> = {
  still_open: 'Still open',
  newly_resolved: 'Newly resolved',
  new_tonight: 'New tonight',
  resolved_earlier: 'Resolved earlier',
}

/** Calls our own API and turns every failure into a message a person can read. */
async function call<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, options).catch((reason: Error) => {
    throw reason.name === 'AbortError' ? reason : new Error('The server could not be reached.')
  })
  const body = await response.json().catch(() => null)
  if (response.ok && body) return body
  throw new Error([body?.error ?? `The server answered ${response.status}.`, ...(body?.details ?? [])].join(' '))
}

export default function Page() {
  const [feed, setFeed] = useState<object | null>(null)
  const [morning, setMorning] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [handover, setHandover] = useState<Handover | null>(null)
  const [error, setError] = useState('')
  const loading = !handover && !error

  // Load the sample feed once, then ask for a handover each time the feed, morning or attempt changes.
  useEffect(() => {
    if (feed) return
    call<{ morningDate: string }>('/api/sample')
      .then(({ morningDate, ...sample }) => {
        setFeed(sample)
        setMorning(morningDate)
      })
      .catch((reason: Error) => setError(reason.message))
  }, [feed, attempt])

  useEffect(() => {
    if (!feed || !morning) return
    const controller = new AbortController()
    const body = JSON.stringify({ ...feed, morningDate: morning })
    call<Handover>('/handover', { method: 'POST', body, signal: controller.signal, headers: { 'content-type': 'application/json' } })
      .then(setHandover)
      .catch((reason: Error) => {
        if (!controller.signal.aborted) setError(reason.message)
      })
    return () => controller.abort()
  }, [feed, morning, attempt])

  const reset = useCallback(() => {
    setHandover(null)
    setError('')
  }, [])
  const choose = (date: string) => {
    if (!date) return
    reset()
    setMorning(date)
  }

  return (
    <main>
      <header>
        <h1>Night-shift handover</h1>
        <div className="picker">
          <button onClick={() => choose(addDays(morning, -1))} disabled={!morning} aria-label="Previous morning">‹</button>
          <label>
            Morning of <input type="date" value={morning} onChange={(event) => choose(event.target.value)} />
          </label>
          <button onClick={() => choose(addDays(morning, 1))} disabled={!morning} aria-label="Next morning">›</button>
        </div>
      </header>

      <section aria-live="polite" aria-busy={loading}>
        {loading && <p className="notice">Reading the logs{morning && ` for ${dayLabel(morning)}`}…</p>}
        {error && (
          <div className="notice failed" role="alert">
            <p>
              <strong>No handover yet.</strong> {error}
            </p>
            <button
              onClick={() => {
                reset()
                setAttempt(attempt + 1)
              }}
            >
              Try again
            </button>
          </div>
        )}
        {handover && <HandoverView handover={handover} />}
      </section>

      <OtherFeed
        onLoad={(next, date) => {
          reset()
          setFeed(next)
          setMorning(date)
        }}
      />
    </main>
  )
}

function HandoverView({ handover }: { handover: Handover }) {
  const { items, sources, leftOut, warnings, hotel, morningDate } = handover
  const groups = GROUPS.map((group) => ({ ...group, items: items.filter((item) => item.priority === group.priority) }))
  return (
    <>
      <p className="summary">
        <strong>{hotel.name}</strong>, shift ended {dayLabel(morningDate)} at 07:00.
        <br />
        {groups.map((group) => `${group.items.length} ${group.count}`).join(', ')}.
      </p>
      {warnings.length > 0 && (
        <ul className="warnings">
          {warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      )}
      {groups
        .filter((group) => group.items.length > 0)
        .map((group) => (
          <div key={group.priority} className={`group ${group.priority}`}>
            <h2>{group.title}</h2>
            {group.items.map((item) => (
              <ItemView key={item.id} item={item} sources={sources} />
            ))}
          </div>
        ))}
      {leftOut.length > 0 && (
        <details>
          <summary>Read as greetings and small talk ({leftOut.length})</summary>
          {leftOut.map(({ id, when, text }) => (
            <SourceView key={id} id={id} source={{ when, text }} />
          ))}
        </details>
      )}
    </>
  )
}

function ItemView({ item, sources }: { item: Item; sources: Record<string, Source> }) {
  return (
    <article>
      <h3>
        {item.title} <span className={`state ${item.state}`}>{STATES[item.state]}</span>
      </h3>
      {item.action && <p className="action">{item.action}</p>}
      {item.flags.map((flag) => (
        <p key={flag} className="flag">
          {flag}
        </p>
      ))}
      <p className="detail">{item.detail}</p>
      <details>
        <summary>
          {item.refs.length === 1 ? 'Show the source' : `Show ${item.refs.length} sources`}
        </summary>
        {/* React prints these as plain text, so HTML inside a log entry is shown and never runs. */}
        {item.refs.map((ref) => (
          <SourceView key={ref} id={ref} source={sources[ref]!} />
        ))}
        <p className="reason">Why it is here: {item.reason}</p>
      </details>
    </article>
  )
}

function SourceView({ id, source }: { id: string; source: Source }) {
  const { text, when, room, guest, status, translation } = source
  const facts = [when, room && `room ${room}`, guest, status && `status ${status}`, id].filter(Boolean)
  return (
    <blockquote>
      <cite>{facts.join(' · ')}</cite>
      <p>{text}</p>
      {translation && <p className="translation">Translation: {translation}</p>}
    </blockquote>
  )
}

/** For support: run the same page on another hotel's feed. */
function OtherFeed({ onLoad }: { onLoad: (feed: object, morning: string) => void }) {
  const [text, setText] = useState('')
  const [problem, setProblem] = useState('')
  const load = () => {
    try {
      const { morningDate, ...feed } = JSON.parse(text)
      setProblem('')
      onLoad(feed, String(morningDate ?? ''))
    } catch {
      setProblem('This is not valid JSON.')
    }
  }
  return (
    <details className="other">
      <summary>Use another feed</summary>
      <label>
        Paste a request body with hotel, events, proseText and morningDate
        <textarea rows={8} value={text} onChange={(event) => setText(event.target.value)} spellCheck={false} />
      </label>
      {problem && <p role="alert">{problem}</p>}
      <button onClick={load}>Load this feed</button>
    </details>
  )
}
