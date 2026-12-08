// Someone nursing a fresh grudge, whose family now feuds with the rival's family, sets a fire at night. One fire a season.
// kind: fire
// spreads: yes
MATCH (a:Person)-[g:GRUDGE]->(b:Person), (a)-[:OF]->(ha:Household)-[f:FEUD]-(hb:Household)<-[:OF]-(b)
WHERE a.away IS NULL AND NOT g.from STARTS WITH 'b' AND g.since <= $day - 2 AND f.since < $day
  AND hb.closed IS NULL AND NOT hb.lane
  AND NOT EXISTS { MATCH (x:Event {kind: 'fire'}) }
RETURN 'fire' AS key, hb.id AS hb, [a.id] + COLLECT { MATCH (v:Person)-[:OF]->(hb) WHERE v.away IS NULL RETURN v.id } AS who, [g.from, f.from] AS causes, hb.place AS at,
  {culprit: a.id, burned: hb.id} AS props,
  'Late at night ' + hb.name + ' caught fire. Someone saw ' + a.name + ' running down the back lane.' AS text
ORDER BY f.since, a.id LIMIT 1
// then
MATCH (h:Household {id: $hb}) SET h.closed = $day, h.closedFrom = $e, h.burned = $day
