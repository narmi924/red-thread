// Someone promised to one person is seen by the river with another. The matchmaker sees everything.
// kind: seen
// spreads: yes
MATCH (a:Person)-[bt:BETROTHED]-(b:Person)-[x:LOVES]->(c:Person)-[:LOVES]->(b), (w:Person {role: 'matchmaker'})
WHERE c <> a AND b.away IS NULL AND c.away IS NULL AND x.since < $day
RETURN b.id + '~' + c.id AS key, [b.id, c.id, w.id] AS who, [x.from, bt.from] AS causes, 'pier' AS at,
  {fiance: a.id, lover: b.id, other: c.id} AS props,
  w.name + ' saw ' + b.name + ' and ' + c.name + ' by the river after dark, though ' + b.name + ' is promised to ' + a.name + '.' AS text
ORDER BY key
