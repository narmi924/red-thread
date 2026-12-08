// An elder and a youngster are tied together: the elder takes the youngster under their wing.
// kind: mentor
// spreads: no
MATCH (t:Thread)-[:BINDS]->(x:Person), (t)-[:BINDS]->(y:Person)
WHERE x <> y AND t.day <= $day AND x.away IS NULL AND y.away IS NULL
  AND NOT EXISTS { (:Event)-[:CAUSED_BY]->(t) }
  AND ((y.age < 16 AND x.age >= 16) OR (x.age >= 60 AND y.age <= 25))
RETURN t.id AS key, x.id AS a, y.id AS b, [x.id, y.id] AS who, [t.id] AS causes, x.home AS at,
  x.name + ' took ' + y.name + ' under ' + x.pos + ' wing.' AS text
ORDER BY key, x.age DESC
// then
MATCH (a:Person {id: $a}), (b:Person {id: $b})
MERGE (a)-[f:FRIEND]->(b) ON CREATE SET f.since = $day, f.from = $e
MERGE (b)-[g:FRIEND]->(a) ON CREATE SET g.since = $day, g.from = $e
MERGE (a)-[:TRUSTS]->(b)
MERGE (b)-[:TRUSTS]->(a)
