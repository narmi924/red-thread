# The matchmaker experiment

When does an AI agent do better with a graph than with the same facts as text, and what does it cost? This file has the method, every number, and where the graph did not win. The README has the short version.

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

The text side often missed the same way again and again. Across all models and tries, on "Bo ends up locked in the constable's cells" it named Bo and Mei 13 times, and on "the lantern shop burns down" Jun and Fen 9 times. Both pairs include someone the wish is about (Bo himself; Fen, the lantern maker's daughter), and neither sets off the chain: Jun and Fen simply marry, and the lantern shop's debt is torn up. `runs.rl` keeps each wrong pair (query in the README).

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
