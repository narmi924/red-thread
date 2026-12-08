// Someone who loves a person hears that person is promised to another, and holds it against the rival.
// kind: jealousy
// spreads: no
MATCH (r:Person)-[l:LOVES]->(b:Person)-[bt:BETROTHED]-(a:Person), (r)-[h:HEARD]->(be:Event)
WHERE be.id = bt.from AND r <> a AND r.away IS NULL AND h.day <= $day
  AND NOT EXISTS { (b)-[:LOVES]->(r) } AND NOT EXISTS { (r)-[:GRUDGE]->(a) }
RETURN r.id + '>' + a.id AS key, r.id AS r, a.id AS a, [r.id] AS who, [be.id, l.from] AS causes, r.home AS at,
  r.name + ' heard that ' + b.name + ' is promised to ' + a.name + '. ' + r.Sub + ' did not sleep that night.' AS text
ORDER BY key
// then
MATCH (r:Person {id: $r}), (a:Person {id: $a}) MERGE (r)-[g:GRUDGE]->(a) ON CREATE SET g.since = $day, g.from = $e
