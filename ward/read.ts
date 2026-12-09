// Read the two contact files in this folder, exactly as SocioPatterns publishes them.
//   hospital_lyon_contacts.dat.gz        the ward: Lyon, Monday 6 December 2010 13:00 to Friday 10 December 14:00
//   HighSchool2013_proximity_net.csv.gz  the school: Marseille, Monday 2 December 2013 12:00 to Friday 6 December
// Both are "t i j group_i group_j", one line per 20-second window in which two badges were close.
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { readContacts, type World } from "../engine/contacts.ts";

const here = dirname(fileURLToPath(import.meta.url));

export const WORLDS: Record<string, { file: string; origin: number; startHour: number; what: string }> = {
  // t counts seconds from Monday 13:00
  ward: { file: "hospital_lyon_contacts.dat.gz", origin: 0, startHour: 13, what: "a geriatric ward of a university hospital in Lyon, France, 6-10 December 2010" },
  // t is a Unix time; 1385982000 is Monday 2 December 2013, 12:00 in Marseille
  school: { file: "HighSchool2013_proximity_net.csv.gz", origin: 1385982000, startHour: 12, what: "nine classes of a high school in Marseille, France, 2-6 December 2013" },
};

const cache = new Map<string, World>();
export function readWorld(name: string): World {
  const def = WORLDS[name];
  if (!def) throw new Error(`no world ${name}; try ${Object.keys(WORLDS).join(" or ")}`);
  if (!cache.has(name)) cache.set(name, readContacts(name, gunzipSync(readFileSync(join(here, def.file))).toString("utf8"), def.origin, def.startHour));
  return cache.get(name)!;
}

export const spreadRule = () => readFileSync(join(here, "..", "rules-ward", "spread.cypher"), "utf8");
