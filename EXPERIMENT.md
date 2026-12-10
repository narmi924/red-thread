# The matchmaker experiment

When does an AI agent do better with a graph than with the same facts as text, and what does it cost? This file has the method, every number, and where the graph did not win, first for the made-up town and then, under [The ward](#the-ward), for a real hospital ward. [Rehearsal without the graph](#rehearsal-without-the-graph) asks whether the graph or the rehearsal did the work, and [By question](#by-question) counts the main results by question instead of by try. The README has the short version.

## Counting the tries

Every try is a `Run` node in `runs.rl`: 2,864 in all, 184 of them pilots (`relate --load runs.rl "MATCH (r:Run) RETURN r.pilot AS pilot, count(*) AS tries"`). The three spending tables below bill 2,925 tries (1,299 under the town, 1,238 under the ward, 388 under rehearsal without the graph). The 61 not in `runs.rl` are 52 on the town's discarded first goals and checks, 7 DeepSeek tries cut off when its budget ran out, and 2 that failed on the provider's side and were run again; all of them are in `runs/`. Result tables count the first three tries of each wish or question (two for GPT-6.2 Sol in rehearsal without the graph), so one that split and got extra tries weighs the same as the rest.

## The task

The town plays a twelve-day season by 46 rules, each one Cypher query. Before the season, the agent may tie one red thread between two people. It gets a wish ("the boatyard burns down", "Granny Lu lives through the season") and must name the pair whose thread makes the wish come true. The answer is checked by playing the season with that thread. There is no partial credit and no grader model.

## Four ways in

The same model, the same wish, the same instructions. Only the way the agent reaches the town changes.

| Way | What the agent gets |
| --- | --- |
| `text` | The whole town written out once: people, households, backstory, who trusts whom, and what each rule does, in plain English. |
| `search` | The same text cut into passages (one per person, household, backstory line, rule, and each person's circle of trust), stored in Relate with a vector index and a full-text index. A `search` tool returns the passages that best match a query by meaning or by keyword, as many times as the agent likes. Vectors come from bge-small-en-v1.5, run locally. |
| `graph` | The town before the season, served read-only by Relate's own MCP server (`relate serve --mcp stdio`): `get_schema` and `read_cypher`. The rules are in the graph as Cypher. |
| `rehearse` | `graph`, plus a `rehearse` tool that plays the whole season on a throwaway copy with one thread tied and lists what happens differently. At most three rehearsals per try. |

## The goals

Goals are generated, not written by hand (`tools/goals.ts`), and were fixed before any model was asked.

1. Play threads. In the 37-person town, all 666. In the bigger towns, threads between people on the same or neighbouring streets, played on that stretch of town (the old town plus four streets), 400 sampled per stretch (300 in the 2,019-person town); old-town threads come from the 37-person run.
2. Anything that happens with a thread and not without one is a candidate ("make it happen"); anything that happens without a thread and stops is one too ("stop it"). Each candidate records how many threads meet it, and the shortest chain of causes (`CAUSED_BY` steps) from the event back to the thread.
3. Four tiers by chain length: 1-2, 3-4, 5-6 and 7 or more steps. Four goals per tier, drawn with a fixed seed, goals met by fewer than 1% of threads first, different kinds of event where possible. In the bigger towns half the goals are on the new streets.
4. A goal that names two people who are themselves an answer is dropped. A goal drawn in a bigger town is played once more on the whole town with one of its threads and kept only if it holds there.
5. The sentence an agent gets is filled in from a template and says what should happen, never which thread to tie.

The eight goals written by hand in November ("Granny Lu lives", "a house burns down", ...) are kept as their own group for comparison with the first round.

## How it was run

- Models: `gpt-6.2-sol` (OpenAI), `claude-sonnet-5-5` (Anthropic), `deepseek-flash` (DeepSeek), reasoning effort high for all three. Anthropic's server-side model fallback was left off, so every answer comes from the model named.
- Every request is streamed; the SDKs' own retries are off; rate limits are waited out. A try stops after 15 minutes and counts as a miss with no answer.
- Each try is written to `runs/<model>.jsonl` as soon as it ends: every query or search, the people and rules that came back, the rehearsals, the answer, the verdict, tokens, cost and seconds. `npm run runs` turns them into `runs.rl`.
- Cost is tallied from token counts at each provider's list price on 2026-12-01, cached input at the cached price (DeepSeek at its peak-hour price throughout).
- All tries are kept, including ones with no answer. No goal, model or seed was changed after results came in.

## What came out

All runs on 2026-12-01. GPT-6.2 Sol on all four towns (37, 326, 922 and 2,019 people) with text, search and graph, three tries per goal; Claude Sonnet 5.5 and DeepSeek Flash on the 37- and 922-person towns with text and graph; all three models with rehearsal on the two hardest tiers of those two towns. Each town has 12 generated goals, four per tier. The figures below count the first three tries of every goal, so every cell weighs the same; the extra tries given to split cells are listed at the end.

**No goal was 7 or more causes away.** In every town the shortest chain of causes from any wish back to a thread was at most 6 steps, so the fourth tier is empty. The tiers below are 1-2, 3-4 and 5-6 steps.

### 1. Near goals: every way works

Wishes one or two causes away came true in 11 or 12 of 12 tries for most models, towns and ways; the lowest were DeepSeek with the graph (8 of 12) and Sol with search (9 of 12) in the 37-person town. For these, the plain text is the cheapest way and loses little or nothing.

### 2. Far goals: the graph is right about twice as often as text

Wishes 5 or 6 causes away, tries that came true:

| Model | Text | Search | Graph | Graph + rehearse |
| --- | --- | --- | --- | --- |
| GPT-6.2 Sol (4 towns) | 18/48 | 17/48 | 36/48 | 24/24 (37 and 922) |
| Claude Sonnet 5.5 (37 and 922) | 7/24 | | 15/24 | 24/24 |
| DeepSeek Flash (37 and 922) | 5/24 | | 12/24 | 19/24 |

The text side often missed the same way again and again. Across these three models and all their tries, on "Bo ends up locked in the constable's cells" it named Bo and Mei 13 times, and on "the lantern shop burns down" Jun and Fen 9 times. Both pairs include someone the wish is about (Bo himself; Fen, the lantern maker's daughter), and neither sets off the chain: Jun and Fen simply marry, and the lantern shop's debt is torn up. `runs.rl` keeps each wrong pair (query in the README).

### 3. Rehearsing a thread first fixes most of the rest

With up to three rehearsals on a copy of the town, GPT-6.2 Sol and Claude Sonnet 5.5 met every goal of the two hardest tiers they tried (48 of 48 each, over two towns); DeepSeek Flash met 42 of 48. For Sol a rehearsal try was also cheaper than a graph-only try (it asked fewer questions and stopped once a rehearsal showed the wish); for Sonnet it cost about the same.

### 4. Cost: text grows with the town, the graph does not

What one try cost GPT-6.2 Sol, by town size:

| People | Text | Search | Graph |
| --- | --- | --- | --- |
| 37 | $0.023 | $0.056 | $0.078 |
| 326 | $0.047 | $0.056 | $0.087 |
| 922 | $0.099 | $0.057 | $0.100 |
| 2,019 | $0.206 | $0.077 | $0.104 |

From the 922-person town on, sending the whole town as text costs as much as asking the graph, and at 2,019 people twice as much. Search stays cheapest at every size.

### 5. Where the graph did not win

- **Near and middle goals:** text and search met them as often as the graph did, for a quarter to a half of the price in the small towns.
- **The 922-person town's hardest goals:** the graph alone met 5 of 12 (Sol), 6 of 12 (Sonnet) and 5 of 12 (DeepSeek), only a little more than text (3, 3 and 2 of 12). Rehearsal met almost all of them.
- **Search** was nearly as good as the graph on the 2,019-person town (31 of 36 against 36 of 36) at three quarters of the price.
- **DeepSeek Flash with the graph** often thought past its output limit and gave no answer (15 of 72 graph tries, against 11 of 72 with text). Those count as misses.
- **Claude Sonnet 5.5** paid two to four times as much with the graph as with text, in both towns.
- **Hand-written goals:** on "Mei marries for love" the graph side met it 2 of 3 times and the text side 3 of 3.

### The first round, for comparison

The November round used GPT-6.2 Astra on the eight hand-written goals (graph 40/40 tries met, text 38/40 at 37 people; text 35/40 at 326 and 922). The same eight goals with GPT-6.2 Sol this time:

| Goal | Text | Graph |
| --- | --- | --- |
| Granny Lu lives | 3/3 | 3/3 |
| The wine shop stays open | 3/3 | 3/3 |
| Lanterns on the bridge | 3/3 | 3/3 |
| Mei marries for love | 3/3 | 2/3 |
| Ning keeps her room | 3/3 | 3/3 |
| Two people elope | 3/3 | 3/3 |
| Granny Lu lives and the bridge is lit | 2/3 | 3/3 |
| A house burns down | 0/3 | 3/3 |

## All the numbers

### Claude Sonnet 5.5

| People | Way | 1-2 steps | 3-4 | 5-6 | 7+ | All | $ a try | tokens a try | queries | s a try | no answer |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 37 | text | 12/12 | 7/12 | 4/12 |  | 23/36 | 0.065 | 11k | 0.0 | 51 | 0 |
| 37 | graph | 11/12 | 12/12 | 9/12 |  | 32/36 | 0.261 | 121k | 7.8 | 127 | 1 |
| 37 | rehearse |  | 12/12 | 12/12 |  | 24/24 | 0.223 | 172k | 9.1 | 81 | 0 |
| 922 | text | 12/12 | 9/12 | 3/12 |  | 24/36 | 0.095 | 69k | 0.0 | 68 | 0 |
| 922 | graph | 12/12 | 11/12 | 6/12 |  | 29/36 | 0.219 | 230k | 12.2 | 69 | 0 |
| 922 | rehearse |  | 12/12 | 12/12 |  | 24/24 | 0.219 | 261k | 12.2 | 73 | 0 |

### DeepSeek Flash

| People | Way | 1-2 steps | 3-4 | 5-6 | 7+ | All | $ a try | tokens a try | queries | s a try | no answer |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 37 | text | 11/12 | 7/12 | 3/12 |  | 21/36 | 0.049 | 44k | 0.0 | 327 | 5 |
| 37 | graph | 8/12 | 10/12 | 7/12 |  | 25/36 | 0.080 | 307k | 13.9 | 385 | 10 |
| 37 | rehearse |  | 11/12 | 10/12 |  | 21/24 | 0.059 | 270k | 14.0 | 258 | 3 |
| 922 | text | 12/12 | 10/12 | 2/12 |  | 24/36 | 0.035 | 70k | 0.0 | 218 | 6 |
| 922 | graph | 11/12 | 11/12 | 5/12 |  | 27/36 | 0.100 | 1241k | 32.3 | 426 | 5 |
| 922 | rehearse |  | 12/12 | 9/12 |  | 21/24 | 0.095 | 1177k | 30.1 | 392 | 3 |

### GPT-6.2 Sol

| People | Way | 1-2 steps | 3-4 | 5-6 | 7+ | All | $ a try | tokens a try | queries | s a try | no answer |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 37 | text | 11/12 | 10/12 | 3/12 |  | 24/36 | 0.023 | 5k | 0.0 | 48 | 1 |
| 37 | search | 9/12 | 10/12 | 1/12 |  | 20/36 | 0.056 | 67k | 21.5 | 61 | 0 |
| 37 | graph | 12/12 | 11/12 | 9/12 |  | 32/36 | 0.078 | 79k | 10.0 | 63 | 0 |
| 37 | rehearse |  | 12/12 | 12/12 |  | 24/24 | 0.059 | 64k | 8.6 | 29 | 0 |
| 326 | text | 12/12 | 12/12 | 6/12 |  | 30/36 | 0.047 | 17k | 0.0 | 65 | 0 |
| 326 | search | 12/12 | 12/12 | 6/12 |  | 30/36 | 0.056 | 72k | 22.4 | 57 | 0 |
| 326 | graph | 12/12 | 12/12 | 10/12 |  | 34/36 | 0.087 | 110k | 14.4 | 84 | 0 |
| 922 | text | 12/12 | 9/12 | 3/12 |  | 24/36 | 0.099 | 42k | 0.0 | 62 | 0 |
| 922 | search | 12/12 | 12/12 | 3/12 |  | 27/36 | 0.057 | 79k | 24.4 | 53 | 0 |
| 922 | graph | 12/12 | 12/12 | 5/12 |  | 29/36 | 0.100 | 139k | 17.0 | 103 | 0 |
| 922 | rehearse |  | 12/12 | 12/12 |  | 24/24 | 0.079 | 120k | 13.8 | 53 | 0 |
| 2019 | text | 12/12 | 7/12 | 6/12 |  | 25/36 | 0.206 | 95k | 0.0 | 70 | 0 |
| 2019 | search | 12/12 | 12/12 | 7/12 |  | 31/36 | 0.077 | 117k | 30.4 | 74 | 0 |
| 2019 | graph | 12/12 | 12/12 | 12/12 |  | 36/36 | 0.104 | 149k | 17.7 | 99 | 0 |

Each cell is the first three tries of each of that tier's four goals (so 12 tries; 8 for the rehearsal rows on tier 2, as rehearsal ran on the two hardest tiers only). "No answer" counts tries that ended without a `TIE:` line: the 15-minute limit, the output limit, or a reply in another format.

### Cells that split, with their extra tries

Where the first three tries of a goal disagreed, the goal got up to ten tries. GPT-6.2 Sol and Claude Sonnet 5.5 reached ten in every split cell; DeepSeek Flash's extra tries stopped at four or five when its budget ran out (7 tries cut off mid-run are kept in `runs/` marked `budget` and not counted).

| Model | Town | Way | Goal | Tier | First 3 | All tries |
| --- | --- | --- | --- | --- | --- | --- |
| Claude Sonnet 5.5 | 37 | graph | t1-01 | 1 | 2/3 | 9/10 |
| Claude Sonnet 5.5 | 37 | text | t2-01 | 2 | 1/3 | 4/10 |
| Claude Sonnet 5.5 | 37 | text | t3-03 | 3 | 2/3 | 3/10 |
| Claude Sonnet 5.5 | 37 | text | t3-04 | 3 | 2/3 | 7/10 |
| Claude Sonnet 5.5 | 922 | graph | t2-04 | 2 | 2/3 | 4/10 |
| Claude Sonnet 5.5 | 922 | text | t2-03 | 2 | 2/3 | 6/10 |
| Claude Sonnet 5.5 | 922 | text | t2-04 | 2 | 1/3 | 4/10 |
| DeepSeek Flash | 37 | graph | t1-04 | 1 | 2/3 | 4/5 |
| DeepSeek Flash | 37 | graph | t2-04 | 2 | 1/3 | 2/5 |
| DeepSeek Flash | 37 | graph | t3-01 | 3 | 2/3 | 2/4 |
| DeepSeek Flash | 37 | graph | t3-03 | 3 | 1/3 | 1/5 |
| DeepSeek Flash | 37 | graph | t3-04 | 3 | 1/3 | 1/4 |
| DeepSeek Flash | 37 | rehearse | t2-04 | 2 | 2/3 | 2/4 |
| DeepSeek Flash | 37 | rehearse | t3-01 | 3 | 2/3 | 2/4 |
| DeepSeek Flash | 37 | rehearse | t3-03 | 3 | 2/3 | 3/4 |
| DeepSeek Flash | 37 | text | t1-01 | 1 | 2/3 | 3/5 |
| DeepSeek Flash | 37 | text | t2-01 | 2 | 2/3 | 4/5 |
| DeepSeek Flash | 37 | text | t2-03 | 2 | 2/3 | 4/5 |
| DeepSeek Flash | 37 | text | t3-03 | 3 | 1/3 | 1/5 |
| DeepSeek Flash | 37 | text | t3-04 | 3 | 2/3 | 2/5 |
| DeepSeek Flash | 922 | graph | t1-01 | 1 | 2/3 | 3/4 |
| DeepSeek Flash | 922 | graph | t2-04 | 2 | 2/3 | 2/4 |
| DeepSeek Flash | 922 | graph | t3-01 | 3 | 1/3 | 1/4 |
| DeepSeek Flash | 922 | graph | t3-02 | 3 | 1/3 | 1/4 |
| DeepSeek Flash | 922 | rehearse | t3-01 | 3 | 1/3 | 1/4 |
| DeepSeek Flash | 922 | rehearse | t3-04 | 3 | 2/3 | 3/4 |
| DeepSeek Flash | 922 | text | t2-04 | 2 | 1/3 | 2/4 |
| DeepSeek Flash | 922 | text | t3-03 | 3 | 1/3 | 1/4 |
| DeepSeek Flash | 922 | text | t3-04 | 3 | 1/3 | 1/4 |
| GPT-6.2 Sol | 2019 | search | t3-03 | 3 | 1/3 | 1/10 |
| GPT-6.2 Sol | 2019 | text | t2-04 | 2 | 1/3 | 5/10 |
| GPT-6.2 Sol | 2019 | text | t3-03 | 3 | 1/3 | 6/10 |
| GPT-6.2 Sol | 2019 | text | t3-04 | 3 | 2/3 | 7/10 |
| GPT-6.2 Sol | 326 | graph | t3-03 | 3 | 1/3 | 3/10 |
| GPT-6.2 Sol | 37 | graph | t2-01 | 2 | 2/3 | 9/10 |
| GPT-6.2 Sol | 37 | search | t2-04 | 2 | 1/3 | 6/10 |
| GPT-6.2 Sol | 37 | search | t3-04 | 3 | 1/3 | 6/10 |
| GPT-6.2 Sol | 37 | text | t1-02 | 1 | 2/3 | 3/10 |
| GPT-6.2 Sol | 37 | text | t2-03 | 2 | 2/3 | 6/10 |
| GPT-6.2 Sol | 37 | text | t2-04 | 2 | 2/3 | 6/10 |
| GPT-6.2 Sol | 922 | graph | t3-02 | 3 | 1/3 | 5/10 |
| GPT-6.2 Sol | 922 | graph | t3-04 | 3 | 1/3 | 2/10 |

## Spending

Tallied from token counts at list price (cached input at the cached price), every try included:

| Model | Main runs | Pilot | Extra tries for split cells | Discarded pilot on the first goals, and checks | Total |
| --- | --- | --- | --- | --- | --- |
| GPT-6.2 Sol | 528 tries, $41.12 | 48, $3.10 | 105, $11.48 | 29, $1.39 | $57.09 |
| Claude Sonnet 5.5 | 192, $33.68 | 48, $7.25 | 49, $9.35 | 16, $1.23 | $51.51 |
| DeepSeek Flash | 192, $13.21 | 48, $2.86 | 37, $2.96 | 7, $0.21 | $19.24 |

1,299 tries in all. DeepSeek is tallied at its peak-hour price; most runs fell in off-peak hours, so the account was charged about half of that.

## What was changed along the way

- **Goal checking, before the full run.** The pilot showed that "the rice shop and the wine shop end their feud" was checked against one rule only, while a partnership between the two shops also ends a feud. Every goal sentence is now checked against all the rules that can make it true (a betrothal can come from three rules, a house can burn from a fire or from the fire next door), and the two kinds of goal that can come true in too many ways (feuds ending, jealousy) were dropped. Goals were made again before any of the runs above; the 44 pilot tries on the old goals are kept in `runs/` as `pilot-oldgoals` and are not counted.
- **The 3,000-person town.** The plan was about 3,000 people. Its season takes 117 s to play, over the one-minute limit set beforehand, so the biggest town has 2,019 people (47 s).
- **Budget.** Runs were capped by what was left on each account. All cells in the plan were run; DeepSeek Flash's extra tries for split cells stopped early, as noted above.

## The ward

The same test on real contacts. The contacts are real; the infection is played over them by one written rule. The question is a contact-tracing one: keep which one person away for which one day, so that this patient never turns positive?

### Data

- **The ward.** SocioPatterns, *Hospital ward dynamic contact network*. A 19-bed geriatric short-stay ward of a university hospital in Lyon, Monday 6 December 2010 13:00 to Friday 10 December 14:00. 75 people wore proximity badges: 29 patients, 27 nurses and nurses' aides, 11 doctors, 8 administrative staff. 32,424 records, each one 20 seconds in which two badges were within about 1.5 m: 14,037 contacts, 648,480 seconds in all. Vanhems et al., PLoS ONE 8(9): e73970 (2013).
- **The school.** SocioPatterns, *High school contact and friendship networks*: 327 students in nine classes of a high school in Marseille, 2 to 6 December 2013, 188,508 records. Mastrandrea, Fournet and Barrat, PLoS ONE 10(9): e0136497 (2015).
- Both files are in `ward/` exactly as published. `ward/read.ts` adds up the 20-second records into seconds per pair per clock hour (a record stamped t covers [t − 20 s, t], so it counts in the hour its window starts in). The ward becomes 4,305 hourly contacts over 97 hours; the school 20,471 over 101.

### The rule

`rules-ward/spread.cypher`, one Cypher query run once per hour with `$t`, `$seconds` (300) and `$delay` (6) as parameters:

- The first case can pass it on from hour 0.
- Anyone else who turns positive in hour t can pass it on from hour t + 6.
- Someone not yet positive turns positive in hour t if, in that hour, their contact seconds with people who can pass it on add up to 300 or more. Everyone who turns positive in the same hour does so together.
- The source written down (`CAUGHT_FROM`) is the contact with the most seconds that hour.

The rule is not a model of any real pathogen. It makes "who could have passed it to whom, along real contacts" a question with one checked answer. `npm run ward -- --seconds 600 --delay 12` plays the week with other numbers, and the page's rule editor does the same in the browser.

The rule was played three ways and compared person by person, hour by hour: in Relate (`engine/ward.ts`), in plain TypeScript (`engine/spread.ts`) and in Python (`ward/spread.py`). All 75 first cases of the ward, with and without someone kept away, and under two other rules, give the same week in all three; so does the browser build (`test/ward.test.ts`). A week of the ward takes about 0.5 s in Relate, the school about 4 s.

### The questions

"Keep which one person away for which one day, so that this patient never turns positive?" A move is one person and one calendar day (Monday from 13:00); all of that person's contacts that day never happen and the week plays again by the rule. The first case and the patient may not be picked: 73 × 5 = 365 legal moves in the ward.

1. For every one of the 75 first cases, play the week, then replay every legal move. Removing contacts can only delay or prevent infections, so a move can only matter if the person kept away is positive by that day; the rest are known to change nothing and are skipped.
2. A pair (first case, patient who turns positive) is a candidate if one to four of the 365 moves keep the patient clear.
3. Each candidate has a chain length (steps from the first case along `CAUGHT_FROM`) and a kind: **the obvious move works** (keeping away whoever passed it to the patient, on the day they did, is an answer) or **it does not** (there is a second route, or the one who passed it on is the first case).
4. Four questions per tier (1–2, 3–4, 5+ steps) and kind, drawn with a fixed seed, patients spread out: 24 in the ward. 16 in the school (3–4 and 5+ steps; every student counts as someone to keep clear). Every answer was played again in Relate before the file was written: `goals/ward.json`, `goals/school.json`. Nothing in them was changed after the first model ran.

Of the ward's 935 pairs of first case and patient who turns positive, 535 (57%) cannot be saved by keeping any one person away for one day. In the school, 8,872 of 18,439 (48%).

In the 5+ step tier where the obvious move works, the only candidates are the same patient (1784) from four different first cases, so those four questions share a patient.

### Four ways in

The same four ways as in the town, with the same tools; only what they hold changes.

| Way | What the agent gets |
| --- | --- |
| `text` | The rule, every person and role, every hourly contact with its seconds, and who turned positive when in the week as it happened. The ward is 66,519 characters (41,620 tokens); the school 258,664 (153,331). |
| `search` | The same facts as passages: one per person per day (their contacts hour by hour), one for the rule, one for who turned positive when. Relate vector and full-text indexes, bge-small-en-v1.5 vectors. |
| `graph` | The week in Relate, read-only through Relate's MCP server: `Person {id, role, positive_t, index_case}`, `CONTACT {t, day, at, seconds}`, and the rule as a `Rule` node holding its Cypher. Who passed it to whom is left out. |
| `rehearse` | `graph`, plus a `rehearse` tool that plays the week on a throwaway copy with one person kept away for one day and says whether the patient stays clear. At most three. |

The answer is one line, `AWAY: <id> <Mon|Tue|Wed|Thu|Fri>`, checked by playing the week again in Relate.

### How it was run

- Models: the cheapest of each provider, all at reasoning effort high: `claude-haiku-5-5` (Anthropic), `deepseek-flash` (DeepSeek), `gpt-6-luna` (OpenAI). Prices checked on 2026-12-09. Haiku's price for a request goes up five times past 100,000 input tokens, which the school's text crosses.
- Claude Haiku 5.5 ran every way on the ward and the school, three tries per question (288 and 192 tries), and text, graph and rehearse on the 37- and 922-person towns (216 tries), so one model has results on both the made-up town and the real ward. DeepSeek Flash and GPT-6 Luna ran text, graph and rehearse on the ward, three tries per question (216 each).
- The 15-minute limit, streaming, retries and records are as in the town. A try that failed on the provider's side (a server error, not an answer) was run again; the failed record stays in `runs/` and only the new one counts.
- **Cost of one try.** Prompts were laid out so the part every question shares (the rule, the people, and for text the whole week) comes first and can be cached. A try's cost then depends on whether another try had just cached that part. Every try also records `alone`: what it would have cost run by itself, with its first request paying to write the cache and later requests in the same try reading what it wrote. The tables report `alone`; the spending below is what was charged.
- A pilot of 28 tries (two questions per way per model) came first and is kept in `runs.rl` marked as pilot, not counted.

### What came out

All runs on 2026-12-09. The figures count the first three tries of every question, so every cell weighs the same.

**1. On the ward every way met most questions.** Out of 72 tries (24 questions, three tries each):

| Patient kept clear | Text | Search | Graph | Graph + rehearse |
| --- | --- | --- | --- | --- |
| Claude Haiku 5.5 | 63/72 | 72/72 | 69/72 | 69/72 |
| DeepSeek Flash | 65/72 | | 71/72 | 72/72 |
| GPT-6 Luna | 63/72 | | 71/72 | 71/72 |

The ward is short as text (42k tokens) and has one rule, where the town has 46. The text side met 23 of 24 tries on the nearest questions and 19 or 20 of 24 on the farthest.

**2. Where the obvious move fails, the text side takes it anyway.** Half the questions are ones where keeping away whoever passed it to the patient, on the day they did, is not an answer. On those, over the three models, text met 86 of 108 tries, graph 106 of 108 and rehearse 104 of 108 (Haiku's search 36 of 36). Where the obvious move works, text met 105 of 108.

The wrong answers show why. All 8 of Claude Haiku 5.5's wrong answers from the text named the person who passed it to the patient; 4 of GPT-6 Luna's 9 did. On question `w3b-03` (doctor 1168 brings it in, keep patient 1352 clear) the text side kept nurse 1181 away on Thursday in 5 of its 9 tries. 1181 did pass it to 1352 on Thursday, but with 1181 at home the patient still turns positive by another route. The answers are doctor 1144, the first person the first case passed it to, on Tuesday or Wednesday. None of the graph side's wrong answers named the person who passed it on. DeepSeek Flash gave no wrong answer from the text: its 7 misses all thought until the output limit and gave no answer.

**3. The high school: text gets long and dear.** The school's week is 153k tokens as text, past the 100k where Haiku's price goes up five times. Claude Haiku 5.5, 48 tries a way:

| | Text | Search | Graph | Graph + rehearse |
| --- | --- | --- | --- | --- |
| Patient kept clear | 33/48 | 44/48 | 39/48 | 47/48 |
| One try | $0.157 | $0.036 | $0.035 | $0.021 |

Of the other three real records that were counted but not run, the office (217 people, 89k tokens) stays under Haiku's 100k line; the conference (403 people, 120k) and the primary school (242 people, 240k) would be over it like the high school. Length, not head count, sets the text's price: the primary school has fewer people than the conference and is twice as long, because its children are near each other far more often.

**4. The same model on the made-up town.** Claude Haiku 5.5, wishes 5 or 6 causes away in the 37- and 922-person towns (24 tries a way): text 4/24, graph 9/24, graph + rehearse 19/24. On the ward's far questions it met 19/24, 24/24 and 24/24. The town's 46 rules make a far wish much harder to trace than one infection rule; rehearsing was worth the most there.

### Where the graph did not win

- **Search** met every ward question with Claude Haiku 5.5 (72 of 72) and 44 of 48 in the school, against 69 and 39 for the graph.
- **On the ward, text was the cheapest way** for Haiku ($0.014 a try, the same as rehearse) and for Luna ($0.006), and met 88% of tries.
- **Haiku with the graph ran out of time.** Its 3 misses on the ward were two tries stopped at 15 minutes and one with no answer; in the school 3 of its 9 misses were the time limit. On the 37-person town 11 of its 36 graph tries ended with no answer.
- **The school's graph side** gave 6 wrong answers, and all 6 kept the student themself at home, which the question rules out. Search did the same twice.

### All the numbers

#### Claude Haiku 5.5, the ward (75 people)

| Way | 1-2 steps | 3-4 | 5+ | Obvious works | Obvious fails | All | $ a try | Tokens | Queries | Seconds | No answer |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| text | 23/24 | 21/24 | 19/24 | 36/36 | 27/36 | 63/72 | 0.014 | 60k | 0.0 | 86 | 1 |
| search | 24/24 | 24/24 | 24/24 | 36/36 | 36/36 | 72/72 | 0.032 | 147k | 10.4 | 146 | 0 |
| graph | 23/24 | 22/24 | 24/24 | 33/36 | 36/36 | 69/72 | 0.023 | 352k | 14.1 | 294 | 3 |
| rehearse | 23/24 | 22/24 | 24/24 | 36/36 | 33/36 | 69/72 | 0.014 | 167k | 10.4 | 139 | 3 |

#### DeepSeek Flash, the ward (75 people)

| Way | 1-2 steps | 3-4 | 5+ | Obvious works | Obvious fails | All | $ a try | Tokens | Queries | Seconds | No answer |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| text | 23/24 | 22/24 | 20/24 | 35/36 | 30/36 | 65/72 | 0.043 | 66k | 0.0 | 101 | 7 |
| graph | 24/24 | 24/24 | 23/24 | 36/36 | 35/36 | 71/72 | 0.039 | 330k | 18.2 | 161 | 1 |
| rehearse | 24/24 | 24/24 | 24/24 | 36/36 | 36/36 | 72/72 | 0.018 | 136k | 11.9 | 63 | 0 |

#### GPT-6 Luna, the ward (75 people)

| Way | 1-2 steps | 3-4 | 5+ | Obvious works | Obvious fails | All | $ a try | Tokens | Queries | Seconds | No answer |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| text | 23/24 | 21/24 | 19/24 | 34/36 | 29/36 | 63/72 | 0.006 | 45k | 0.0 | 29 | 0 |
| graph | 24/24 | 23/24 | 24/24 | 36/36 | 35/36 | 71/72 | 0.008 | 152k | 12.3 | 177 | 0 |
| rehearse | 24/24 | 24/24 | 23/24 | 36/36 | 35/36 | 71/72 | 0.003 | 46k | 7.6 | 38 | 0 |

#### Claude Haiku 5.5, the high school (327 people)

| Way | 1-2 steps | 3-4 | 5+ | Obvious works | Obvious fails | All | $ a try | Tokens | Queries | Seconds | No answer |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| text |  | 15/24 | 18/24 | 20/24 | 13/24 | 33/48 | 0.157 | 178k | 0.0 | 126 | 1 |
| search |  | 21/24 | 23/24 | 22/24 | 22/24 | 44/48 | 0.036 | 161k | 11.8 | 178 | 1 |
| graph |  | 19/24 | 20/24 | 19/24 | 20/24 | 39/48 | 0.035 | 438k | 16.5 | 381 | 3 |
| rehearse |  | 23/24 | 24/24 | 24/24 | 23/24 | 47/48 | 0.021 | 338k | 14.4 | 184 | 1 |

#### Claude Haiku 5.5, the made-up towns (37 and 922 people)

| Town | Way | 1-2 steps | 3-4 | 5-6 | All | $ a try | Tokens | Queries | Seconds | No answer |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 37 | text | 11/12 | 5/12 | 2/12 | 18/36 | 0.003 | 9k | 0.0 | 24 | 0 |
| 37 | graph | 8/12 | 8/12 | 6/12 | 22/36 | 0.031 | 178k | 9.4 | 216 | 11 |
| 37 | rehearse | 11/12 | 9/12 | 9/12 | 29/36 | 0.037 | 239k | 10.3 | 180 | 7 |
| 922 | text | 12/12 | 7/12 | 2/12 | 21/36 | 0.010 | 66k | 0.0 | 26 | 0 |
| 922 | graph | 12/12 | 11/12 | 3/12 | 26/36 | 0.113 | 569k | 16.6 | 258 | 3 |
| 922 | rehearse | 12/12 | 12/12 | 10/12 | 34/36 | 0.069 | 488k | 13.9 | 164 | 2 |

Each cell is the first three tries of each question. "Obvious works" and "obvious fails" split the same tries by the kind of question. "No answer" counts tries that ended without an `AWAY:` line (`TIE:` in the towns): the 15-minute limit, the output limit, or a reply in another format.

### Cells that split, with their extra tries

Where the first three tries of a question disagreed, Claude Haiku 5.5 got up to five tries (40 cells).

| World | Way | Question | Tier | First 3 | All tries |
| --- | --- | --- | --- | --- | --- |
| ward | graph | w1a-03 | 1 | 2/3 | 3/5 |
| ward | graph | w2a-03 | 2 | 2/3 | 4/5 |
| ward | graph | w2a-04 | 2 | 2/3 | 4/5 |
| ward | rehearse | w1b-04 | 1 | 2/3 | 4/5 |
| ward | rehearse | w2b-04 | 2 | 1/3 | 3/5 |
| ward | text | w1b-03 | 1 | 2/3 | 3/5 |
| ward | text | w3b-02 | 3 | 2/3 | 4/5 |
| ward | text | w3b-04 | 3 | 2/3 | 4/5 |
| school | graph | s2a-02 | 2 | 2/3 | 4/5 |
| school | graph | s2a-03 | 2 | 2/3 | 4/5 |
| school | graph | s2b-01 | 2 | 1/3 | 1/5 |
| school | graph | s2b-04 | 2 | 2/3 | 4/5 |
| school | graph | s3a-01 | 3 | 2/3 | 3/5 |
| school | graph | s3a-03 | 3 | 2/3 | 4/5 |
| school | graph | s3a-04 | 3 | 2/3 | 3/5 |
| school | graph | s3b-01 | 3 | 2/3 | 3/5 |
| school | rehearse | s2b-03 | 2 | 2/3 | 4/5 |
| school | search | s2a-02 | 2 | 2/3 | 4/5 |
| school | search | s2a-03 | 2 | 2/3 | 3/5 |
| school | search | s2b-03 | 2 | 2/3 | 4/5 |
| school | search | s3b-03 | 3 | 2/3 | 4/5 |
| school | text | s2a-03 | 2 | 2/3 | 4/5 |
| school | text | s2b-04 | 2 | 1/3 | 2/5 |
| school | text | s3a-01 | 3 | 2/3 | 4/5 |
| school | text | s3a-02 | 3 | 1/3 | 3/5 |
| school | text | s3b-01 | 3 | 1/3 | 2/5 |
| school | text | s3b-02 | 3 | 2/3 | 3/5 |
| 37 | graph | t1-04 | 1 | 2/3 | 4/5 |
| 37 | graph | t2-01 | 2 | 2/3 | 3/5 |
| 37 | rehearse | t1-01 | 1 | 2/3 | 3/5 |
| 37 | text | t1-02 | 1 | 2/3 | 3/5 |
| 37 | text | t2-02 | 2 | 2/3 | 3/5 |
| 37 | text | t3-03 | 3 | 2/3 | 2/5 |
| 922 | graph | t2-04 | 2 | 2/3 | 3/5 |
| 922 | graph | t3-02 | 3 | 2/3 | 3/5 |
| 922 | graph | t3-03 | 3 | 1/3 | 2/5 |
| 922 | rehearse | t3-02 | 3 | 2/3 | 4/5 |
| 922 | rehearse | t3-04 | 3 | 2/3 | 4/5 |
| 922 | text | t2-03 | 2 | 1/3 | 3/5 |
| 922 | text | t3-03 | 3 | 2/3 | 4/5 |

Over these cells: 73/120 in the first three tries, 133/200 in all.

### Spending

Tallied from token counts at list price (cached input at the cached price), every try included, errors too:

| Model | Main runs | Pilot | Extra tries for split cells | Failed on the provider's side, run again | Total |
| --- | --- | --- | --- | --- | --- |
| Claude Haiku 5.5 | 696, $22.84 | 16, $1.04 | 80, $5.56 |  | $29.44 |
| DeepSeek Flash | 216, $6.28 | 6, $0.24 |  |  | $6.52 |
| GPT-6 Luna | 216, $0.99 | 6, $0.03 |  | 2, $0.01 | $1.03 |

1,238 tries in all, $37.00 at list price.

DeepSeek is tallied at its peak-hour price; the account was charged 43.62 yuan (about $6.00).

### What was changed along the way

All before the first full run unless noted.

- **Hours.** A first try cut hours from the first record in the file, 2 min 20 s off the clock in the ward. Hours now start on the clock (Monday 13:00 in the ward, 12:00 in the school), and a record counts in the hour its 20 seconds start in. The questions were drawn again; the earlier trial runs are not in `runs/`.
- **Questions where the one who passed it on is the first case** count as "the obvious move fails": the obvious answer is not allowed.
- **Caching.** Prompts were reordered so the part every question shares comes first. The cost of one try is reported as `alone` (see How it was run), because a multi-turn agent with caching turned off would cost several times what anyone pays.
- **Provider errors.** The runner had retried only rate limits and dropped connections. After a GPT-6 Luna try stopped on an OpenAI server error, server errors are waited out and retried too, and a try that still failed is run again.
- **Order of runs.** The pilot put Claude Haiku 5.5's full run about $4 over its budget. The plan cut from the end, which would have dropped Haiku on the made-up towns, the only same-model comparison between the town and the ward. The school's third try was moved after the towns instead, to be cut first. In the end the money was enough for all of it.
- **The cost chart's x-axis.** Planned as people; drawn as the length of the week as text, because on real records the two do not go together (see 3).

## Rehearsal without the graph

In the four ways above, the rehearse tool only ever came with the graph, so "graph + rehearse" cannot say how much of its score is the graph's and how much the rehearsal's. On 10 December, after those results were in, the same tool was given to the text side and the search side. The questions, the wishes, the judging and the rest of the prompts did not change.

| Way | What the agent gets |
| --- | --- |
| `text-rehearse` | `text`, plus the `rehearse` tool. |
| `search-rehearse` | `search`, plus the `rehearse` tool. |

The tool is the same code as in `rehearse`, at most three rehearsals per try, and its note is the same sentence added to each way's own instructions (`tools/lib/prompts.ts`, `tools/lib/wardbrief.ts`). A rehearsal loads a fresh copy of the world into Relate and plays it again by the same Cypher rules with the one change, so the agent gets Relate's answer even when it never sees the graph.

### How it was run

- **Claude Haiku 5.5:** the ward, text and search with rehearsal, three tries per question (144 tries); the school, search with rehearsal, three tries (48), and text with rehearsal, three rounds of the 16 questions (48); the 37- and 922-person towns, text with rehearsal on the two hardest tiers, three tries (48).
- **GPT-6 Luna:** the ward, text with rehearsal, three tries (72).
- **GPT-6.2 Sol:** the 37- and 922-person towns, text with rehearsal, the eight wishes 5 or 6 causes away, two tries each (16). With rehearsals, a try that sends the 922-person town as text cost $0.17 to $0.40, and the account had room for 16. They are compared with the first two tries of the other ways on the same wishes.
- Search with rehearsal ran on the ward and the school only. DeepSeek Flash did not run.
- 12 trial tries came first (one or two questions per world and model), kept in `runs.rl` as pilot and not counted. The runner, the 15-minute limit, the records and the `alone` cost are as before.

### What came out

| Same model, same questions | Text | Text + rehearse | Search | Search + rehearse | Graph | Graph + rehearse |
| --- | --- | --- | --- | --- | --- | --- |
| Ward, Claude Haiku 5.5 | 63/72, $0.014 | 68/72, $0.011 | **72/72**, $0.032 | 71/72, $0.012 | 69/72, $0.023 | 69/72, $0.014 |
| Ward, GPT-6 Luna | 63/72, $0.006 | 68/72, $0.006 | | | **71/72**, $0.008 | **71/72**, $0.003 |
| High school, Claude Haiku 5.5 | 33/48, $0.157 | 43/48, $0.141 | 44/48, $0.036 | 45/48, $0.013 | 39/48, $0.035 | **47/48**, $0.021 |
| Towns of 37 and 922, wishes 5-6 causes away, GPT-6.2 Sol | 4/16, $0.083 | **16/16**, $0.162 | 3/16, $0.086 | | 8/16, $0.117 | **16/16**, $0.077 |
| The same wishes, Claude Haiku 5.5 | 4/24, $0.008 | 13/24, $0.015 | | | 9/24, $0.142 | **19/24**, $0.102 |

Each cell is right tries, then the cost of one try (`alone`). The ward, school and Haiku rows are the first three tries of every question; Sol's row is the first two, because text with rehearsal ran twice.

| Wishes 5-6 causes away | Text | Text + rehearse | Graph | Graph + rehearse |
| --- | --- | --- | --- | --- |
| 37 people, GPT-6.2 Sol, two tries | 2/8, $0.042 | **8/8**, $0.042 | 6/8, $0.091 | **8/8**, $0.059 |
| 922 people, GPT-6.2 Sol, two tries | 2/8, $0.124 | **8/8**, $0.281 | 2/8, $0.143 | **8/8**, $0.095 |
| 37 people, Claude Haiku 5.5, three tries | 2/12, $0.004 | **9/12**, $0.013 | 6/12, $0.033 | **9/12**, $0.038 |
| 922 people, Claude Haiku 5.5, three tries | 2/12, $0.012 | 4/12, $0.017 | 3/12, $0.250 | **10/12**, $0.165 |

- **The rehearsal did most of the work.** GPT-6.2 Sol met all 16 far wishes with text and rehearsal, as many as with the graph and rehearsal; without rehearsal it met 4 from the text and 8 from the graph. On the ward, text with rehearsal went from 63 to 68 of 72 for both Haiku and Luna; on the school, from 33 to 43 of 48.
- **It took away the obvious wrong answer.** With the text alone, 8 of Haiku's 9 misses on the ward and 4 of Luna's 9 kept away the person who passed it to the patient. With rehearsal, one each. On the questions where that move fails, the first rehearsal kept that person away in 44 of the 72 tries, and when the patient still turned positive the agent tried someone else.
- **When text with rehearsal was wrong, it had run out.** All 13 of its wrong answers on the ward and the school came after three rehearsals none of which kept the patient clear. On the towns, 13 of Haiku's 19 misses had used all three.
- **A small model in a big world still needed the graph.** Claude Haiku 5.5 on the 922-person town met 4 of 12 far wishes with text and rehearsal and 10 of 12 with the graph and rehearsal; one tier nearer (3 or 4 causes), 9 of 12 against 12 of 12. On the 37-person town the two were level at 9 of 12.
- **A long text stays costly.** On the school (153k tokens as text), Claude Haiku 5.5 paid $0.141 a try for text and rehearsal, $0.021 for the graph and rehearsal and $0.013 for search and rehearsal. On the 922-person town a try of text and rehearsal cost GPT-6.2 Sol $0.281, three times the $0.095 of the graph and rehearsal: 3.1 turns and 129k input tokens a try, almost none of them cached, where the graph and rehearsal had 151k, 78% cached. For Haiku the same town as text is 66k tokens, and there text with rehearsal was the cheaper way ($0.017 against $0.165) but met 4 of 12.
- **Search with rehearsal** met about as many as search alone (71/72 and 45/48, against 72/72 and 44/48) for about a third of the price, because it searched less: 6 and 8 searches a try instead of 10 and 12. Its 3 misses on the school kept the student themself at home, which the question rules out, without having rehearsed.

### All the numbers

The same columns as the tables under The ward. For these two ways, Queries counts searches and rehearsals together.

#### Claude Haiku 5.5, the ward (75 people)

| Way | 1-2 steps | 3-4 | 5+ | Obvious works | Obvious fails | All | $ a try | Tokens | Queries | Seconds | No answer |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| text-rehearse | 24/24 | 22/24 | 22/24 | 36/36 | 32/36 | 68/72 | 0.011 | 117k | 1.4 | 48 | 0 |
| search-rehearse | 24/24 | 23/24 | 24/24 | 36/36 | 35/36 | 71/72 | 0.012 | 114k | 7.5 | 74 | 1 |

#### GPT-6 Luna, the ward (75 people)

| Way | 1-2 steps | 3-4 | 5+ | Obvious works | Obvious fails | All | $ a try | Tokens | Queries | Seconds | No answer |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| text-rehearse | 24/24 | 23/24 | 21/24 | 36/36 | 32/36 | 68/72 | 0.006 | 116k | 1.8 | 22 | 0 |

#### Claude Haiku 5.5, the high school (327 people)

| Way | 1-2 steps | 3-4 | 5+ | Obvious works | Obvious fails | All | $ a try | Tokens | Queries | Seconds | No answer |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| text-rehearse |  | 21/24 | 22/24 | 24/24 | 19/24 | 43/48 | 0.141 | 416k | 1.8 | 68 | 1 |
| search-rehearse |  | 21/24 | 24/24 | 23/24 | 22/24 | 45/48 | 0.013 | 129k | 8.8 | 87 | 0 |

#### The made-up towns (37 and 922 people)

| Model | Town | Way | 3-4 | 5-6 | All | $ a try | Tokens | Queries | Seconds | No answer |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Claude Haiku 5.5 | 37 | text-rehearse | 7/12 | 9/12 | 16/24 | 0.010 | 53k | 2.4 | 78 | 0 |
| Claude Haiku 5.5 | 922 | text-rehearse | 9/12 | 4/12 | 13/24 | 0.014 | 197k | 2.2 | 53 | 0 |
| GPT-6.2 Sol | 37 | text-rehearse |  | 8/8 | 8/8 | 0.042 | 15k | 2.4 | 41 | 0 |
| GPT-6.2 Sol | 922 | text-rehearse |  | 8/8 | 8/8 | 0.281 | 132k | 2.1 | 56 | 0 |

### Spending

Tallied the same way, every try included:

| Model | Main runs | Pilot | Total |
| --- | --- | --- | --- |
| Claude Haiku 5.5 | 288 tries, $5.98 | 8, $0.12 | $6.10 |
| GPT-6 Luna | 72, $0.18 | 2, $0.01 | $0.19 |
| GPT-6.2 Sol | 16, $2.58 | 2, $0.31 | $2.89 |

388 tries in all, $9.18. The README's report card (36 tries of `npm run bench` with Claude Haiku 5.5 on new ward questions) was charged $0.59 more; the card itself shows $0.64, the sum of the `alone` costs. Its tries are not in `runs/`.

### What was changed along the way

- **Added after the results.** The two ways were added after the four ways' results were in and published. No earlier try was run again or changed, and the question files were not touched.
- **Two tries for GPT-6.2 Sol.** Three would not fit in the account; see How it was run.
- **The school with text and rehearsal** is the costliest cell, so it ran one whole round of the 16 questions at a time, to stop between rounds if the money ran short. All three rounds fit (15/16, 14/16, 14/16).
- **Order.** Claude Haiku 5.5's cells and the OpenAI cells ran at the same time, on separate accounts, and the first round of the school with text and rehearsal ran alongside Haiku's other cells once the money clearly covered both. Every try starts from the same world and prompt, so the order does not change a result.

## By question

The tries above are not independent. The same model reading the same text tends to make the same mistake every time it is asked (on "Bo ends up locked in the constable's cells" the text side named Bo and Mei in 15 of its 23 tries), so ten right tries can be one easy question asked ten times. The experiment asked 96 different questions: 48 generated wishes in the four towns, the 8 written by hand, 24 on the ward and 16 on the school.

Here the README's top lines are counted by question instead of by try. Each cell is the number of questions met in every one of their first three tries, then the number met in none.

| Questions | Text | Search | Graph | Graph + rehearse | Text + rehearse | Search + rehearse |
| --- | --- | --- | --- | --- | --- | --- |
| Town, wishes 5-6 causes away, GPT-6.2 Sol, four towns (16) | 5, 9 | 5, 9 | **11, 2** | | | |
| The same in the 37- and 922-person towns, first two tries (8) | 2, 6 | 1, 6 | 4, 4 | **8, 0** | **8, 0** | |
| The same wishes, Claude Haiku 5.5 (8) | 0, 6 | | 2, 4 | **5, 1** | 4, 3 | |
| Ward, obvious answer wrong (12) | 5, 0 | **12, 0** | 10, 0 | 9, 0 | 7, 0 | 11, 0 |
| High school, Claude Haiku 5.5 (16) | 8, 2 | 12, 0 | 8, 0 | **15, 0** | 12, 0 | 13, 0 |

On the ward, a question counts as met in every try only if every model met it in every try: text, graph and graph with rehearsal ran with three models, search and search with rehearsal with Claude Haiku 5.5, text with rehearsal with Haiku and GPT-6 Luna.

By question the picture is the same as by try: from the text alone, 9 of Sol's 16 far wishes were never met, against 2 from the graph. In the two towns where rehearsal ran, none of the 8 was missed every time once Sol could rehearse, from the graph or from the text.
