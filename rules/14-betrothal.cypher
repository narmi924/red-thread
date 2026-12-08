// Two people in love, from houses that are not feuding, are betrothed through the matchmaker.
// kind: betrothal
// spreads: yes
MATCH (a:Person)-[x:LOVES]->(b:Person)-[y:LOVES]->(a), (a)-[:OF]->(ha:Household), (b)-[:OF]->(hb:Household),
      (m:Person {role: 'matchmaker'})
WHERE a.id < b.id AND ha <> hb AND a.away IS NULL AND b.away IS NULL AND m.away IS NULL
  AND x.since < $day AND y.since < $day
  AND NOT EXISTS { (ha)-[:FEUD]-(hb) }
  AND NOT EXISTS { (a)-[:BETROTHED|MARRIED]-() } AND NOT EXISTS { (b)-[:BETROTHED|MARRIED]-() }
RETURN a.id + '+' + b.id AS key, a.id AS a, b.id AS b, [a.id, b.id, m.id] AS who, [x.from, y.from] AS causes, hb.place AS at,
  m.name + ' carried the red papers between ' + ha.name + ' and ' + hb.name + '. ' + a.name + ' and ' + b.name + ' are betrothed.' AS text
ORDER BY key LIMIT 1
// then
MATCH (a:Person {id: $a}), (b:Person {id: $b}) CREATE (a)-[:BETROTHED {since: $day, from: $e}]->(b)
