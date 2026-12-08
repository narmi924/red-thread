// Two people in love who cannot marry, because one is promised elsewhere or their families feud, run away together.
// kind: elope
// spreads: yes
MATCH (a:Person)-[x:LOVES]->(b:Person)-[y:LOVES]->(a), (a)-[:OF]->(ha:Household), (b)-[:OF]->(hb:Household)
WHERE a.id < b.id AND ha <> hb AND a.away IS NULL AND b.away IS NULL
  AND x.since <= $day - 2 AND y.since <= $day - 2
  AND NOT EXISTS { (a)-[:BETROTHED|MARRIED]-(b) }
  AND NOT EXISTS { (a)-[:MARRIED]-() } AND NOT EXISTS { (b)-[:MARRIED]-() }
  AND (EXISTS { (a)-[:BETROTHED]-() } OR EXISTS { (b)-[:BETROTHED]-() } OR EXISTS { (ha)-[:FEUD]-(hb) })
OPTIONAL MATCH (a)-[bt1:BETROTHED]-(j1:Person)
OPTIONAL MATCH (b)-[bt2:BETROTHED]-(j2:Person)
OPTIONAL MATCH (ha)-[f:FEUD]-(hb)
RETURN a.id + '+' + b.id AS key, a.id AS a, b.id AS b, j1.id AS j1, j2.id AS j2,
  [a.id, b.id] + COLLECT { MATCH (h:Person {head: true})-[:OF]->(hh:Household) WHERE hh IN [ha, hb] AND h.away IS NULL RETURN h.id } AS who, [x.from, y.from, bt1.from, bt2.from, f.from] AS causes, 'pier' AS at,
  {jilted: coalesce(j1.id, j2.id), blame: [ha.id, hb.id]} AS props,
  a.name + ' and ' + b.name + ' slipped away on a night boat, upriver, and did not come back.' AS text
ORDER BY key LIMIT 1
// then
MATCH (j:Person {id: $j1}), (r:Person {id: $b}) MERGE (j)-[g:GRUDGE]->(r) ON CREATE SET g.since = $day, g.from = $e;
MATCH (j:Person {id: $j2}), (r:Person {id: $a}) MERGE (j)-[g:GRUDGE]->(r) ON CREATE SET g.since = $day, g.from = $e;
MATCH (p:Person)-[bt:BETROTHED]-() WHERE p.id IN [$a, $b] DELETE bt;
MATCH (p:Person) WHERE p.id IN [$a, $b] SET p.away = 'eloped'
