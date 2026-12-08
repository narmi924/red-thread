// Put your own agent in the matchmaker's seat: grow a town from a seed, draw its goals, and write the town as it
// stands before the season to a Relate file your agent can query over MCP. Then check its answer with npm run judge.
//
//   npm run board -- --seed 42 [--streets 3]
import { resolve } from "node:path";
import { arg } from "./lib/town.ts";
import { TIERS } from "./lib/goals.ts";
import { prepareBench } from "./lib/bench.ts";

const SEED = Number(arg("seed", "1"));
const STREETS = Number(arg("streets", "3"));
const bench = await prepareBench(SEED, STREETS, { perTier: Number(arg("per-tier", "2")), perDistrict: Number(arg("pairs-per-district", "120")), log: console.log });
const board = resolve(bench.board()).replace(/\\/g, "/");

console.log(`\nTown seed ${SEED}: ${bench.people} people. The board (the town before the season, rules included as Cypher):\n  ${board}\n`);
console.log("Goals. Your agent gets one sentence and answers with one pair of person ids:");
for (const g of bench.goals) console.log(`  ${g.id.padEnd(6)} ${TIERS[g.tier - 1].padEnd(10)} ${g.ask}`);
const args = ["serve", "--database", ":memory:", "--load", board, "--read-only", "--mcp", "stdio"];
console.log(`\nServe it to your agent, read-only, with the Relate CLI:\n  relate ${args.map((a) => (a.includes(" ") ? `"${a}"` : a)).join(" ")}`);
console.log(`\nor in .mcp.json:\n${JSON.stringify({ mcpServers: { "red-thread": { command: "relate", args } } }, null, 2)}`);
console.log(`\nThe brief we give models: "You are the matchmaker of a river town. Before the season starts you may tie exactly one red thread between two people. ... Finish with: TIE: <person id> <person id>"`);
console.log(`\nCheck an answer (plays the season, exit code 0 when the goal is met, 1 when it is not):\n  npm run judge -- --seed ${SEED} --streets ${STREETS} --goal ${bench.goals[0]?.id ?? "t1-01"} --tie <person id> <person id>`);
