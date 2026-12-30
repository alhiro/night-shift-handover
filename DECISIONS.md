# Decisions

**Time:** 30 December 2026, in one sitting. Started 17:15, stopped building 19:27 WIB, so 2 h 12 min on the clock. About half
an hour of that went to getting repository access and an API key, which leaves under two hours of focused work. Commits
after 19:27 only tidy `AGENTS.md` and correct this note.

**How it was made:** with Claude, from start to finish. I brought the rules I already work by: simple code, a bug memory
in the repo, one thin rules file, lint that can block the build. I chose the hosting and which model to use. Claude wrote
the code, the tests and the first draft of this file.

## What I built

- `POST /handover`. It takes the events, the free-text log and a morning, and returns items with an action, a priority,
  a state, flags and sources.
- A page on the same endpoint. Pick a morning, read what to act on first, open the original words behind every item.
- JSON log lines for each request: which hotel, which morning, which entries, and the rule behind every priority.
- Tests with made-up rooms, plus the two mornings from the brief compared line by line with a list made by reading the
  data. Lint, types and tests run before every build, so a red check blocks the deploy.

## What I skipped, and why

| Skipped | Why |
| --- | --- |
| Storage | Every request brings its whole history, so there is nothing that can go out of date |
| Login, rate limit, spending cap | Needed before a real hotel uses it, not to judge a handover |
| Scheduler, link to the hotel system | The brief hands the data over as input |
| A model that writes the handover | It would read more smoothly, but I could no longer promise that every sentence is in the log |
| Browser tests in the repo | The page was checked with a throwaway Playwright script: dates, sources, loading, failure, retry, HTML in a log |
| Deploy on push | Vercel is not linked to GitHub yet. A deploy is started by hand, clones `main` and runs the same checks |

## Following a matter across nights

1. Every event and every matter in the log becomes an entry with a topic, a room or place, and open or closed. It
   belongs to the shift that ends at 07:00 hotel time. Later entries are left out before anything is linked.
2. Entries about the same topic in the same room become one thread. A corridor leak has no room, so it links by place.
3. The state compares the last handover with this one:

| At the last handover | Now | State |
| --- | --- | --- |
| not there | open or closed | `new_tonight` |
| open | open | `still_open` |
| open | closed | `newly_resolved` |
| closed | closed | `resolved_earlier`, shown one more morning, then dropped |
| closed | open again | `new_tonight`, with the flag "Recorded as settled, then raised again" |

Something is open until the log says it is closed. "I assume it sorted itself out" stays open.

When it is not clear that two entries belong together, I show two items. A manager can live with a duplicate. A wrong
merge hides something that is still open. If a later entry for the same room is closed and mentions the same thing, the
open item says so.

## Keeping it grounded

**The model reads, the code decides.** Code cuts the log into blocks. Claude Haiku 5.5 gives one answer per block:
language, translation, topic, rooms, and whether it is finished. State, priority and action come from code. Events are
read by word rules, and only those the rules cannot read go to the model.

So a manager only ever reads three kinds of text: the original words in quotes, a translation that is marked as one, and
fixed sentences from the code. The model has no place to write anything else.

Its answers are checked against the log:

- "Finished" needs the exact words from the log as proof. Without them, or with "I assume" next to them, it stays open.
- A room has to be in the text, and not only as a landmark ("near 215").
- A translation that loses or changes a number is thrown away. The original is shown with a flag.
- It cannot play down safety or health: there the word rules set the topic and have to agree before it is closed.
- It cannot drop a line. Greetings that are left out are listed under the handover.
- If it skips a block or fails twice, simple word rules read the log instead, and a warning says so.

The last step compares the finished handover with the input. A source that is not in the input word for word, an item
without a source, or an open entry that is missing gives a 500 and no handover.

**Incomplete or contradictory entries** get a flag. The code says what does not add up and does not pick a side. From
the sample:

- 309 "checks out tomorrow", written at 00:45. Both dates are given, with the 4-night stay that points to one of them.
- The parcel for 117 is marked resolved, but the text says it is still at the desk. It stays open.
- 205 is checked in, but the bed was not slept in.
- 220 wants a deposit back that no entry says was taken.
- The note from 214 gives orders to the handover tool and asks for a credit. It is shown as a guest note. Nothing in it
  was followed.

## Where AI helped most

Speed on the wide, dull part: word rules, edge cases, tests with made-up hotels, and logs in Chinese, Malay, Tamil, Thai,
Japanese and Vietnamese.

**One AI change that was wrong.** Claude's first version let the model decide how to split a paragraph into matters. All
tests passed.

- **Checked against:** the brief, which says repeated requests must stay consistent, and the 19 items expected for 30 May.
- **Test:** the same request several times to the deployed service, then the `log_read` lines in the runtime logs.
- **Result:** 19 items once, 20 the next time. The model had cut "the guest is fine" out of the aircon entry and made it
  a matter of its own.
- **Correction:** `32645a0`. Code cuts the log, the model gives exactly one answer per block.

The check stayed useful, so it is now a script. It signs the log with another name each time, so the model has to read it
again. Checking this way caught three more mistakes, all in [MEMORY.md](MEMORY.md) (7, 9 and 11).

```bash
npm run repeat -- 2026-05-30 10 https://night-shift-handover-lake.vercel.app
```

Same check against the deployed service at `c8d75da`: 10 of 10 fresh reads gave the same 19 items for 30 May, and 10 of 10
the same 13 items for 29 May.

The model is worth its trouble: of 26 new sentences the word rules alone label 5 right. With the model it was 26, 25 and 25
in three reads (`npm run labels`).

## Limits on unseen input

- An event goes to the model only when the word rules find nothing in it. A known word in another meaning is read wrong:
  "Guest lost his voice" becomes lost property.
- A bullet with two problems becomes two items only when they are about different rooms. Otherwise the second one is in the
  quote, but gets no item of its own.
- A night needs a date in its heading. Without one, the log counts as last night's and a warning says so.
- Rooms in the log have to be written as numbers, or as "room A12". "Room twelve-oh-four" is missed.
- Links need the same topic. "Toilet is leaking" one night and "plumber fixed the toilet" the next stay two items, with a
  hint on the open one.
- Translations are only checked for numbers. In one test "the ring of the guest in 1502 was found" came back as "The
  guest's ring was found in room 1502". That is why the original is always one click away.
- The same request gives the same answer, because the reading is remembered. A log with one word changed is read again,
  and a line on the edge can then go either way: "Good evening, I am on duty, the system is down" was small talk in 4 of
  6 reads and an item in 2.

## Hours 3 to 6

1. Thirty real night logs with the right answers next to them, run on every change to the prompt, the model or the word
   rules. Count open matters that were missed and wrong merges. Everything else is guessing without this.
2. Let the manager close or correct an item. Each correction is also the next test case.
3. Login, a rate limit and a spending cap per hotel, and an alert when a feed is still empty at 07:00.
4. Let the model suggest links between entries with different words, shown as "may be the same as" and never merged by
   itself.
5. Settings per hotel: when the shift ends, how rooms are named.

## What surprised me

How much hangs on the word "tomorrow". The deposit note for 309 was written at 00:45, so "tomorrow" is this morning or the
next one, depending on who wrote it. A clean sentence with either date would have looked right, and one of the two loses
the deposit.
