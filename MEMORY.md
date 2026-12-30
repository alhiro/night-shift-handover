# Bug memory

Mistakes made in this repo, so nobody (person or AI) repeats them.
Status is one of: active, solved, replaced, recurring.

## 1. A source was attached to the wrong item (solved)

- **What happened:** the first draft added the check-in record as a source when a flag's text contained the same
  night label. Every item with a flag about that night got room 210's check-in as evidence.
- **Cause:** matching on display text instead of on ids.
- **Fix:** a flag carries the ids it is based on (`Flag.refs`). Items only collect those.
- **Do not try again:** linking anything by its label.

## 2. The cache made tests depend on each other (solved)

- **What happened:** two reader tests failed because an earlier test had already "read" the same words.
- **Fix:** `cache.clear()` before each test. In production the cache is wanted: same words, same handover.

## 3. The AI Gateway needs a card on file, even for free credit (replaced)

- **What happened:** the docs say a Vercel function can call the gateway with its own token and no key. The first
  deploy did, and got `403 customer_verification_required`. The handover still worked because the word rules took over.
- **How it was found:** `log_read_failed` in the runtime logs, with the full reason.
- **Fix:** call the Claude API directly (`lib/claude.ts`) with `ANTHROPIC_API_KEY`.

## 4. Two headings for the same night gave two entries the same id (solved)

- **What happened:** found in review, before any feed did it. The second page of a night restarted the numbering.
- **Fix:** nights with the same morning share one list of blocks in `splitLog`.

## 5. "police report" turned a passport scan into a safety incident (solved)

- **What happened:** a made-up feed had "needs a new scan for the police report system". The word "police" won.
- **Fix:** the order in `lib/topics.ts` matters. Specific topics come first.
- **Do not try again:** adding a single strong word to a topic without a test that uses it in another meaning.

## 6. The same request gave 19 items once and 20 items the next time (solved)

- **What happened:** the model was allowed to split a block. Sometimes it cut "the guest is fine, still in …" out of the
  aircon bullet and made it a matter of its own.
- **How it was found:** the same request sent several times to the deployed service, then `log_read` in the runtime logs.
- **Fix:** code cuts the log into matters (`splitLog`), the model gives exactly one answer per block.
- **Do not try again:** letting the model decide how many entries there are.
