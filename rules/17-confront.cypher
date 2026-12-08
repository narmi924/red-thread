// The one who was promised hears the talk, and turns on the rival.
// kind: confront
// spreads: no
MATCH (s:Event {kind: 'seen'})
MATCH (a:Person)-[h:HEARD]->(s) WHERE a.id = s.fiance
MATCH (b:Person) WHERE b.id = s.lover
MATCH (c:Person) WHERE c.id = s.other
WITH s, a, b, c, h
WHERE a.away IS NULL AND h.day <= $day AND EXISTS { (a)-[:BETROTHED]-(b) } AND NOT EXISTS { (a)-[:GRUDGE]->(c) }
RETURN s.id AS key, a.id AS a, c.id AS c, [a.id] AS who, [s.id] AS causes, a.home AS at,
  a.name + ' heard what the street was saying about ' + b.name + ' and ' + c.name + '. ' + a.Sub + ' swore ' + c.name + ' would pay.' AS text
ORDER BY key
// then
MATCH (a:Person {id: $a}), (c:Person {id: $c}) MERGE (a)-[g:GRUDGE]->(c) ON CREATE SET g.since = $day, g.from = $e
