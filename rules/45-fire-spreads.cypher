// Fire jumps to the house next door when either one is full of lamp oil or spirits.
// kind: spread
// spreads: yes
MATCH (e:Event {kind: 'fire'}) WHERE e.day < $day
MATCH (h1:Household) WHERE h1.id = e.burned
MATCH (p1:Place {id: h1.place})-[:NEXT_TO]-(p2:Place)<-[:BASED_AT]-(h2:Household)
WHERE h2.burned IS NULL AND NOT h2.lane AND (h1.flammable OR h2.flammable)
MATCH (hp:Person {head: true})-[:OF]->(h2)
RETURN h2.id AS key, h2.id AS hb, COLLECT { MATCH (v:Person)-[:OF]->(h2) WHERE v.away IS NULL RETURN v.id } AS who, [e.id] AS causes, h2.place AS at, {burned: h2.id} AS props,
  'Sparks from ' + h1.name + ' landed on ' + h2.name + '. By dawn it was ash.' AS text
ORDER BY key
// then
MATCH (h:Household {id: $hb}) SET h.closed = $day, h.closedFrom = $e, h.burned = $day
