# Night-shift handover

Turns a hotel's night events and free-text logs into a handover the morning manager can act on in a minute:
what to act on first, what is pending, and what is only for information. Every line links back to what was logged.

- **Page:** https://night-shift-handover-lake.vercel.app
- **API:** `POST https://night-shift-handover-lake.vercel.app/handover`

## Try it

```bash
BASE=https://night-shift-handover-lake.vercel.app

# The sample feed from the brief, for the morning of 30 May
curl -s "$BASE/api/sample?morning=2026-05-30" | curl -s -X POST "$BASE/handover" -H 'content-type: application/json' -d @-

# Your own feed
curl -s -X POST "$BASE/handover" -H 'content-type: application/json' -d '{
  "hotel": { "id": "demo", "name": "Demo Inn", "timezone": "+08:00" },
  "events": [],
  "proseText": "## Night of Fri 29 May\n\n- 冷气坏了，501 房的客人很生气。",
  "morningDate": "2026-05-30"
}'
```

On the page, "Use another feed" takes the same JSON body.

## Run it locally

Needs Node 22.18 or newer.

```bash
npm ci
npm run dev      # http://localhost:3000
npm run check    # lint, types and tests; npm run build runs this first
```

Set `ANTHROPIC_API_KEY` (see `.env.example`) to let Claude read the free-text log and unusual events. Without it the
service still works: word rules read everything, foreign text stays untranslated, and the handover says so.

Two checks need a running service, because they look at what the model does:

```bash
npm run repeat -- 2026-05-30 5 https://night-shift-handover-lake.vercel.app   # does the same log give the same items?
npm run labels -- https://night-shift-handover-lake.vercel.app                # does it understand words the rules do not know?
```

## The answer

```jsonc
{
  "morningDate": "2026-05-30",
  "items": [
    {
      "title": "Room 309, Jaydeep Suthkumar: deposit",
      "action": "Collect the deposit, or let finance decide, before the guest checks out.",
      "detail": "Logged Sat 30 May 00:45: \"Guest checks out tomorrow morning. …\"",
      "flags": ["\"Tomorrow\" in this entry (Sat 30 May 00:45) can mean Sat 30 May or Sun 31 May. …"],
      "text": "title, action, detail and flags in one string",
      "priority": "act",          // act, pending or fyi
      "reason": "Money is not settled and the guest is leaving or has left.",
      "state": "still_open",      // still_open, newly_resolved, new_tonight or resolved_earlier
      "refs": ["evt_0006", "evt_0007", "log-2026-05-28-08", "evt_0014"]
    }
  ],
  "sources": { "evt_0007": { "text": "…", "when": "Wed 27 May 00:15", "room": "309", "guest": "…", "status": "unresolved" } },
  "leftOut": [{ "id": "log-2026-05-28-12", "when": "…", "text": "…" }], // greetings and small talk, word for word
  "warnings": [],
  "requestId": "…"                // search the logs for this
}
```

| Status | When |
| --- | --- |
| 200 | A handover. An empty or silent feed gives a warning, never "all clear" |
| 400 | Malformed JSON, a date that does not exist, a wrong field type. `details` says where |
| 500 | The handover could not be generated or did not pass the last check |

## Find out why a handover looked wrong

Every request writes JSON lines with `requestId`, `hotelId` and `morningDate`. Search for the `requestId` from the
answer and read them in order:

| `event` | Tells you |
| --- | --- |
| `request` | How much came in |
| `log_read`, `log_read_failed` | Whether Claude or the word rules read the log, and what was rejected and why |
| `entries_read` | How many entries counted, and what was left out as later or as chatter |
| `item` | One line per item: its sources, state, priority and the rule behind it |
| `handover`, `rejected`, `failed` | How it ended |

The lines carry ids and reasons, no guest names and no log text.

## More

- [AGENTS.md](AGENTS.md): how the code is laid out and the rules for changing it
- [DECISIONS.md](DECISIONS.md): what was built, what was skipped and why
- [MEMORY.md](MEMORY.md): mistakes already made here
