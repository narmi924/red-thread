// A proposal from a house you owe money to is hard to refuse.
// kind: answer
// spreads: yes
MATCH (a:Person)-[l:LOVES]->(b:Person), (a)-[:OF]->(ha:Household), (b)-[:OF]->(hb:Household)-[o:OWES]->(ha)
MATCH (h:Person {head: true})-[:OF]->(hb)
WHERE l.proposed < $day AND a.away IS NULL AND b.away IS NULL
  AND NOT EXISTS { (a)-[:BETROTHED|MARRIED]-() } AND NOT EXISTS { (b)-[:BETROTHED|MARRIED]-() }
RETURN a.id + '>' + b.id AS key, a.id AS a, b.id AS b, [h.id, b.id, a.id] AS who, [l.proposal, o.from] AS causes, hb.place AS at,
  h.name + ' owes ' + ha.name + ' ' + toString(o.amount) + ' strings of cash. ' + h.Sub + ' could not say no: ' + b.name + ' is promised to ' + a.name + '.' AS text
ORDER BY key
// then
MATCH (a:Person {id: $a}), (b:Person {id: $b}) CREATE (a)-[:BETROTHED {since: $day, from: $e, forced: true}]->(b)
