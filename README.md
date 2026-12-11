<h1 align="center"><img src="assets/red-thread.png" width="56" align="absmiddle" alt=""> Red Thread</h1>

<p align="center">Two worlds that run on Cypher inside Relate: a shadow-puppet town of 37 people, and a real hospital ward of 75.<br>Both are tests for AI agents, and every answer is checked by playing it out.</p>

<p align="center"><a href="https://narmi924.github.io/red-thread/">Play the town</a> | <a href="https://narmi924.github.io/red-thread/ward.html">Open the ward</a> | <a href="https://youtu.be/eSKS2KBMQ-Q">Two-minute video</a></p>

<p align="center"><img src="assets/town-and-ward.jpg" alt="Left: the town, with a fire on day 8 pulled back through every cause to the red thread. Right: the ward, with patient 1702's infection pulled back to the first case."></p>

Both pages run in your browser with no key and no sign-up. Each world is one Relate file, `town.rl` and `ward.rl`, that you can query with one command or serve to an agent: [how Relate is used, and why](#how-it-uses-relate).

**Three minutes, nothing to install**

1. [The town](https://narmi924.github.io/red-thread/): click Mei, then Bo (point at anyone to see who they are). Let the season play, then click the "fire" slip: the thread is pulled back through every cause.
2. [The ward](https://narmi924.github.io/red-thread/ward.html): click patient 1377, top left, and watch the week. Click patient 1702 to pull the infection back to 1377. Press Keep someone away, click doctor 1148, pick Tue: 50 positive becomes 1. Then press Watch an AI try and pick "Patient 1377 brings it in. Keep patient 1702 clear."
3. With the [Relate CLI](https://relatedb.ai), no clone, ask the same file who passed it to patient 1702:

   ```bash
   relate --load https://github.com/narmi924/red-thread/blob/main/ward.rl "MATCH path = (:Person {id: 1702})-[:CAUGHT_FROM*]->(:Person {index_case: true}) RETURN [n IN nodes(path) | n.id + ' ' + n.role] AS chain"
   ```

**What 2,864 tries found.** Five models, four ways of handing them the world: as text, as searchable passages (Relate vector and full-text indexes), as a graph over Relate's MCP server, or as the graph plus a rehearsal on a copy. Which model ran which way is under [Results](#results). Every try, pilots included, is in `runs.rl`; [how they are counted](EXPERIMENT.md#counting-the-tries).

| | Text | Search | Graph | Graph + rehearse |
| --- | --- | --- | --- | --- |
| Town, wishes 5-6 causes away (GPT-6.2 Sol, four towns) | 18/48 | 17/48 | **36/48** | |
| The same, in the two towns where rehearsal ran (37 and 922 people) | 6/24 | 4/24 | 14/24 | **24/24** |
| Real ward, questions where the obvious answer is wrong (three models) | 86/108 | | **106/108** | 104/108 |
| The same, Claude Haiku 5.5 only | 27/36 | **36/36** | **36/36** | 33/36 |
| Real high school, 153k tokens as text (Claude Haiku 5.5) | 33/48, $0.157 a try | 44/48, $0.036 | 39/48, $0.035 | **47/48, $0.021** |

**Is it the graph or the rehearsal?** 376 of those tries, run on 10 December, gave the same rehearse tool to the text and the search side. Each cell is without the rehearsal, then with it:

| | Text | Search | Graph |
| --- | --- | --- | --- |
| Town, wishes 5-6 causes away, 37 and 922 people (GPT-6.2 Sol, two tries each) | 4/16 → **16/16** | | 8/16 → **16/16** |
| The same wishes (Claude Haiku 5.5, three tries each) | 4/24 → 13/24 | | 9/24 → **19/24** |
| Real ward, obvious answer wrong (Claude Haiku 5.5 and GPT-6 Luna; search: Haiku) | 56/72 → 64/72 | 36/36 → 35/36 | 71/72 → 68/72 |
| Real high school (Claude Haiku 5.5) | 33/48 → 43/48 | 44/48 → 45/48 | 39/48 → **47/48** |

On the town and the school the rehearsal did most of the work. With it, Sol got every far wish right from plain text, and on the school text and search came within a few tries of the graph. On the ward the graph was already at 71 of 72 without it; rehearsal brought the text from 56 to 64. Two gaps stayed. Claude Haiku 5.5 on the 922-person town got 4 of 12 far wishes from text and rehearsal, 10 of 12 from the graph and rehearsal. And a long text stays costly: on the 153k-token school Haiku paid $0.14 a try for text and rehearsal against $0.02 for the graph and rehearsal, and Sol paid $0.28 on the 922-person town against $0.10.

**What to do with this.**

- The answer is one or two steps away and the world fits in a prompt: send it as text. It is the cheapest way and got about as many right as the others.
- The world is long or keeps growing: put it in Relate. On the 153k-token school a try with the text cost $0.14 to $0.16; with search, the graph or the rehearsal, $0.01 to $0.04.
- The answer is several steps away: let the agent try its answer on a copy first. Relate makes the copy cheap: it runs inside the process, so the world is built again in a fresh in-memory graph and played by the same Cypher rules, half a second for the ward's week. A strong model can then work from text; a small model on a big world still needs the graph.

## Use case

For people building AI agents. You can hand an agent what it needs to know as one long text, as passages it can search, or as a graph it can query. Which one gets the answer right, for which questions, and at what price? Red Thread answers with a test where every answer is checked by playing it out.

The town has 37 people in 12 households, and bigger versions of up to 2,019 people. Jun has wanted to marry Mei since spring. The teahouse owes the cloth shop 40 strings. The wine shop's grain bill is due on day 6, Granny Lu's cough is getting worse, and news only travels between people who trust each other. You tie one red thread between two people, and twelve days play out by 46 rules, each one a Cypher query. Click any event and the thread is pulled back through every cause. Cut it, and the season replays without it.

The relationships that matter are the ones the story runs on: who loves, owes, supplies and trusts whom, and, for every event, what caused it.

**The test.** A model gets a wish ("the lantern shop burns down") and must name the one thread that makes it come true. The season is played with that thread, and the wish either happens or it doesn't. Wishes are generated by playing threads and kept fixed; the hardest ones sit 5 or 6 causes away from the thread. The model gets the town one of four ways: as text, as searchable passages (Relate vector and full-text indexes), as a graph through Relate's MCP server, or as the graph plus a tool to rehearse a thread on a copy of the town.

**The ward** runs the same test on real contacts: a geriatric ward of a Lyon hospital, 6 to 10 December 2010, where 75 patients and staff wore proximity badges. The contacts are real. The infection is played over them by one rule in Relate, one Cypher query an hour: 5 minutes within an hour near someone who can pass it on, and you have it; 6 hours later you can pass it on. You pick who brings it in on Monday, watch it spread hour by hour, and pull any case back to the first one. The question is a contact-tracing one: keep which one person away for which one day, so that this patient never turns positive? The answer is checked by playing the week again without that person's contacts that day.

## How it uses Relate

<p align="center"><img src="assets/architecture.svg" alt="The whole system: two worlds written as seeds and Cypher rules run on Relate in the browser and in Node, each world is saved as one .rl file, a model gets the world four ways, and every answer goes back to Relate to be played by the same rules before the try is kept in runs.rl."></p>

- **Mode:** single file. `town.rl` is the town with one full season; `ward.rl` and `school.rl` are the ward and the high school with one week played; `runs.rl` is every try of the experiment.
- **Why this mode:** a town or a ward is a file you can hand to anyone, query with one command, or serve to an agent. The browser builds the same graph from the same seed or contact records and the same rules. The same choices always give the same history, and tests check that the Node and WebAssembly builds agree.
- **What the graph models:**
  - `Person`, `Household`, `Place`, `Thread`, `Event`, `Rule`.
  - `LOVES`, `BETROTHED`, `MARRIED`, `FRIEND`, `GRUDGE`, `TRUSTS` between people; `OWES`, `SUPPLIES`, `FEUD`, `PARTNER`, `KIN` between households.
  - Every event has `INVOLVES`, `AT`, and `CAUSED_BY` to the events or thread that made it happen; every starting relationship points to a day-0 backstory event.
  - `HEARD` records who learned of each event, from whom, and on which day.
  - In `ward.rl` and `school.rl`: `Person {id, role, positive_t, index_case}`; `CONTACT {t, day, at, seconds}` for every pair of people and clock hour they were near each other; `CAUGHT_FROM {t, seconds}` from everyone who turned positive to whoever passed it on; the rule as a `Rule` node holding its Cypher.
  - In `runs.rl`: `(:Run)-[:FOR]->(:Goal)-[:IN]->(:World)`, `(:Run)-[:STEP]->(:Step)-[:NEXT]->(:Step)`, `(:Step)-[:SAW]->(:Person)`, `(:Step)-[:READ]->(:Rule)`, `(:Run)-[:TIED]->(:Person)` in the town, `(:Run)-[:KEPT_AWAY {day}]->(:Person)` in the ward.
- **Rehearsal:** the `rehearse` tool loads the world into a fresh in-memory Relate graph, plays it again by the same Cypher rules with the agent's one change, and lists what differs from the world as it was (`tools/lib/plays.ts`, `tools/ward.ts`). A week of the ward takes about 0.5 s, a season of the 37-person town 0.5 s, of the 922-person town 8 s.
- **Relate features used:** `@relate/relate-wasm` in a Web Worker (the season, the ward's week, every trace, the rule editors and the in-page agent all run in your tab), OPFS persistence, `@relate/relate` in Node, `relate serve --mcp stdio` for the agents, vector and full-text indexes with `SEARCH` for the search condition, variable-length paths, `COLLECT`/`EXISTS` subqueries, query parameters for the ward's rule, and the CLI.

One try from start to finish, as kept in `runs.rl`: Claude Haiku 5.5 on the ward with the graph and the rehearse tool, 9 December.

<p align="center"><img src="assets/one-try.svg" alt="One recorded try as a sequence: the model gets the question, sends Cypher queries to the ward graph over Relate's MCP server, rehearses keeping doctor 1148 away on Wednesday (patient 1702 still turns positive), queries again, rehearses Tuesday (1702 stays clear), answers AWAY: 1148 Tue, the runner plays the week again to check it, and the try is written to runs.rl. 11 tool calls, 44 seconds, $0.006."></p>

## Setup and run

Node 22.18 or newer, and the [Relate CLI](https://relatedb.ai) 1.4.0 or newer for the queries below (checked with 1.6.0).

```bash
npm install
npm run dev        # the stage, at http://localhost:5199
npm test           # 35 checks, about five minutes
```

Query the files directly, no build needed. Without cloning, the CLI reads them from GitHub:

```bash
relate --load https://github.com/narmi924/red-thread/blob/main/town.rl "MATCH (n) RETURN labels(n)[0] AS label, count(*) AS nodes ORDER BY nodes DESC"

# Why did the boatyard burn? Pull the fire back to the thread.
relate --load town.rl "MATCH p = (e:Event {kind: 'fire'})-[:CAUSED_BY*]->(t:Thread) RETURN [n IN nodes(p) | n.text] AS chain ORDER BY length(p) DESC LIMIT 1"

# How news of the elopement spread, and who told whom.
relate --load town.rl "MATCH (p:Person)-[h:HEARD]->(:Event {kind: 'elope'}) OPTIONAL MATCH (s:Person {id: h.from}) RETURN h.day AS day, p.name AS heard, s.name AS told_by ORDER BY day"

# The rules that move the town.
relate --load town.rl "MATCH (r:Rule) RETURN r.file AS rule, r.about AS what_it_does ORDER BY r.n"

# The ward by role, and how many turned positive in the week stored (patient 1377 brought it in).
relate --load ward.rl "MATCH (p:Person) RETURN p.role AS role, count(*) AS people, count(p.positive_t) AS positive_this_week ORDER BY people DESC"

# Pull patient 1702's infection back to the first case, hop by hop (hours after Monday 13:00).
relate --load ward.rl "MATCH path = (:Person {id: 1702})-[:CAUGHT_FROM*]->(:Person {index_case: true}) RETURN [n IN nodes(path) | n.id + ' ' + n.role] AS chain, [r IN relationships(path) | r.t] AS hours"

# Which staff spent the most time near patients: six nurses, 42% of all staff time near patients.
relate --load ward.rl "MATCH (s:Person)-[c:CONTACT]-(:Person {role: 'PAT'}) WHERE s.role <> 'PAT' RETURN s.id AS id, s.role AS role, sum(c.seconds) AS seconds_with_patients ORDER BY seconds_with_patients DESC LIMIT 6"

# The ward by way in and model, first three tries of each question: the four ways, then rehearsal with text or search.
relate --load runs.rl "MATCH (r:Run {town: 'ward'}) WHERE NOT r.pilot AND r.rep <= 3 RETURN r.cond AS way, r.model AS model, sum(CASE WHEN r.ok THEN 1 ELSE 0 END) AS kept_clear, count(*) AS tries, round(avg(r.alone) * 1000) / 1000 AS dollars_a_try ORDER BY way, model"

# Who the text side kept away when it got the ward wrong, and what works instead.
relate --load runs.rl "MATCH (r:Run {town: 'ward', cond: 'text', ok: false})-[k:KEPT_AWAY]->(p:Person) MATCH (r)-[:FOR]->(g:Goal) RETURN g.goal AS question, p.pid + ' ' + k.day AS kept_away, g.answers AS what_works, count(*) AS times ORDER BY times DESC LIMIT 5"

# Which wishes the text side got wrong most often, and the pair it named instead.
relate --load runs.rl "MATCH (r:Run {cond: 'text', ok: false})-[:FOR]->(g:Goal) RETURN g.town AS town, g.ask AS wish, r.tie AS pair, count(*) AS times ORDER BY times DESC LIMIT 5"

# How often each way met the wish, by how many causes lay between wish and thread.
relate --load runs.rl "MATCH (r:Run)-[:FOR]->(g:Goal {group: 'generated'}) WHERE NOT r.pilot RETURN r.model AS model, r.cond AS way, g.tier AS tier, sum(CASE WHEN r.ok THEN 1 ELSE 0 END) AS met, count(*) AS tries ORDER BY model, way, tier"

# What one try costs as the town grows (GPT-6.2 Sol).
relate --load runs.rl "MATCH (r:Run {model: 'gpt-6.2-sol'}) WHERE NOT r.pilot RETURN r.people AS people, r.cond AS way, round(avg(r.cost) * 1000) / 1000 AS dollars, count(*) AS tries ORDER BY people, way"

# Who the graph runs looked at on their way to burning down the lantern shop.
relate --load runs.rl "MATCH (r:Run {cond: 'graph', ok: true, town: '37'})-[:FOR]->(:Goal {ask: 'The lantern shop burns down.'}) MATCH (r)-[:STEP]->(:Step)-[:SAW]->(p:Person) RETURN p.name AS person, p.role AS role, count(DISTINCT r) AS runs ORDER BY runs DESC LIMIT 8"
```

Give your own model the test. Each seed grows a new town with new wishes, or draws new questions from the ward, so answers can't be learned in advance (keys go in `.env`, see `.env.example`; models: `gpt-6.2-sol`, `claude-sonnet-5-5`, `claude-haiku-5-5`, `gpt-6-luna`, `deepseek-flash`):

```bash
npm run bench -- --model gpt-6.2-sol --seed 7 --streets 2     # takes the test, prints a report card
npm run board -- --seed 7 --streets 2                         # or: serve that town to your own agent over MCP, print the wishes
npm run judge -- --seed 7 --streets 2 --goal t2-02 --tie linhao yongxiu   # play your agent's answer
npm run bench -- --world ward --model claude-haiku-5-5 --seed 42          # the ward's test (or --world school)
npm run bench -- --world ward --model claude-haiku-5-5 --seed 42 --per-tier 1 --cond all   # every way in, side by side
```

`--cond all` gives the same fresh questions every way in and prints them side by side. The last line above, run on 10 December:

```text
Report card: claude-haiku-5-5 on the ward, seed 42, 6 questions, 1 try each

                               text     search      graph      graph       text     search
                                                           +rehearse  +rehearse  +rehearse
  1-2 steps                     2/2        2/2        2/2        2/2        2/2        2/2
  3-4 steps                     2/2        2/2        1/2        2/2        2/2        2/2
  5+ steps                      1/2        2/2        2/2        2/2        2/2        2/2
  obvious move works            3/3        3/3        3/3        3/3        3/3        3/3
  obvious move fails            2/3        3/3        2/3        3/3        3/3        3/3
  all                           5/6        6/6        5/6        6/6        6/6        6/6
  one try                    $0.013     $0.041     $0.024     $0.013     $0.008     $0.008
  seconds a try                  70        156        398         94         25         50

  36 tries, $0.64, 18 min; 1 gave no answer within 15 minutes (counted as missed)
```

Swap in your own model with `--model`; `--cond text,graph` runs only those ways.

Play seasons and weeks, and rerun the experiment:

```bash
npm run ward                                # a week from patient 1377, hour by hour, in Relate
npm run ward -- --trace 1702                # how it reached patient 1702
npm run ward -- --away 1148:Tue             # keep doctor 1148 away on Tuesday: 50 positive becomes 1
npm run ward -- --seconds 600 --delay 12    # the same week under another rule
npm run season -- mei:bo                    # tie Mei and Bo and print the season
npm run goals -- --town 922                 # make the wishes for a town (fixed before any model runs)
npm run experiment -- --plan pilot --dry    # what a plan would run and cost
npm run runs                                # rebuild runs.rl and the page's charts from runs/
```

## Where the data lives

- `town.rl`: the 37-person town, its rules, and the season where Mei and Bo are tied.
- `runs.rl`: every try of the experiment, step by step, as a graph. The raw records are `runs/*.jsonl`.
- `town/`: the four towns' seeds (37, 326, 922 and 2,019 people). `goals/`: their wishes, and the ward's and the school's questions.
- `rules/*.cypher`: the town's rules, one per file. `rules-ward/spread.cypher`: the ward's rule.
- `ward.rl`, `school.rl`: the ward (75 people, 4,305 hourly contacts) and the high school (327 people, 20,471), each with its rule and one week played.
- `ward/`: the two contact files as published, the script that reads them, and the rule written again in plain Python to check Relate's weeks against. Both are from SocioPatterns: the ward from Vanhems et al., PLoS ONE 8(9): e73970 (2013); the school from Mastrandrea, Fournet and Barrat, PLoS ONE 10(9): e0136497 (2015).

## Results

**The town** (1,299 tries, GPT-6.2 Sol, Claude Sonnet 5.5 and DeepSeek Flash, towns of 37 to 2,019 people):

| Wish 5-6 causes from the thread | Text | Search | Graph | Graph + rehearse |
| --- | --- | --- | --- | --- |
| GPT-6.2 Sol, 4 towns (rehearsal: 37 and 922 people) | 18/48 | 17/48 | **36/48** | **24/24** |
| Claude Sonnet 5.5, 37 and 922 people | 7/24 | | 15/24 | **24/24** |
| DeepSeek Flash, 37 and 922 people | 5/24 | | 12/24 | 19/24 |

| One try, GPT-6.2 Sol | 37 people | 326 | 922 | 2,019 |
| --- | --- | --- | --- | --- |
| Text | $0.023 | $0.047 | $0.099 | $0.206 |
| Search | $0.056 | $0.056 | $0.057 | $0.077 |
| Graph | $0.078 | $0.087 | $0.100 | $0.104 |
| Graph + rehearse | $0.059 | | $0.079 | |

- For wishes one or two causes away, every way works and the text is cheapest.
- For wishes five or six causes away, the graph is right about twice as often as the text, and letting the agent rehearse a thread on a copy of the town fixes most of what is left.
- The text's price grows with the town; the graph's barely moves. From about 900 people on, sending the town as text costs as much as asking the graph, and at 2,019 people twice as much.
- The graph did not always win: in the 922-person town it met only 5 of 12 of the hardest wishes with GPT-6.2 Sol, and DeepSeek Flash often ran out of output thinking over the graph. Search was the cheapest way at every size.

**The ward** (Claude Haiku 5.5, DeepSeek Flash and GPT-6 Luna, three tries per question; 24 questions on the ward, 16 on a high school in Marseille with 327 students):

| Patient kept clear | Text | Search | Graph | Graph + rehearse |
| --- | --- | --- | --- | --- |
| Ward, Claude Haiku 5.5 | 63/72 | **72/72** | 69/72 | 69/72 |
| Ward, DeepSeek Flash | 65/72 | | 71/72 | **72/72** |
| Ward, GPT-6 Luna | 63/72 | | **71/72** | **71/72** |
| High school, Claude Haiku 5.5 | 33/48 | 44/48 | 39/48 | **47/48** |

| One try, Claude Haiku 5.5 | Text | Search | Graph | Graph + rehearse |
| --- | --- | --- | --- | --- |
| Ward (42k tokens as text) | $0.014 | $0.032 | $0.023 | $0.014 |
| High school (153k tokens) | $0.157 | $0.036 | $0.035 | $0.021 |

- Over every possible first case, 57% of the patients who turn positive could not have been kept clear by keeping any one person away for one day. The questions are drawn from the rest.
- In half the questions the obvious move, keeping away whoever passed it to the patient on the day they did, is not an answer. On those, the three models met 86 of 108 tries with text and 106 of 108 with the graph. All 8 of Claude Haiku 5.5's wrong answers from the text kept away the person who passed it to the patient.
- The high school's week is 153k tokens as text, past the point where Haiku's price goes up five times. There the text cost $0.157 a try and met 33 of 48; the graph with rehearsal met 47 of 48 at $0.021.
- The graph did not always win. With Claude Haiku 5.5, search did as well or better on both (72/72 and 44/48, against 69/72 and 39/48), and on the small ward the text was the cheapest way for Haiku and Luna.

Everything is in [EXPERIMENT.md](EXPERIMENT.md), and every try is in `runs.rl`.

## Built with

Relate 1.4.0, Vite, TypeScript, Canvas 2D, Web Audio, transformers.js (bge-small-en-v1.5 for the search condition's vectors). The stage calls no model unless you run one with your own key. The models tested were GPT-6.2 Sol, Claude Sonnet 5.5 and DeepSeek Flash on the town, and Claude Haiku 5.5, DeepSeek Flash and GPT-6 Luna on the ward.

AI coding tools: used Claude Code to speed up prototyping, refactoring, and testing.

## License

The code is MIT. The two contact files in `ward/`, and `ward.rl` and `school.rl` built from them, are SocioPatterns data under CC BY-NC-SA.
