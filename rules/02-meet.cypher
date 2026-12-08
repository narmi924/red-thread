// A man and a woman, unmarried, of age and close in age, from different houses, are tied together: they fall for each other.
// kind: meet
// spreads: no
MATCH (t:Thread)-[:BINDS]->(a:Person), (t)-[:BINDS]->(b:Person), (a)-[:OF]->(ha:Household), (b)-[:OF]->(hb:Household)
WHERE a.id < b.id AND t.day <= $day AND a.away IS NULL AND b.away IS NULL
  AND NOT EXISTS { (:Event)-[:CAUSED_BY]->(t) }
  AND ha <> hb AND a.sex <> b.sex AND a.age >= 16 AND b.age >= 16 AND a.age <= 45 AND b.age <= 45 AND abs(a.age - b.age) <= 15
  AND NOT EXISTS { (a)-[:MARRIED]-() } AND NOT EXISTS { (b)-[:MARRIED]-() }
RETURN t.id AS key, a.id AS a, b.id AS b, [a.id, b.id] AS who, [t.id] AS causes, 'bridge' AS at,
  CASE
    WHEN EXISTS { (a)-[:LOVES]->(b) } THEN b.name + ' finally noticed ' + a.name + '. They talked on the bridge until the lamps were lit.'
    WHEN EXISTS { (b)-[:LOVES]->(a) } THEN a.name + ' finally noticed ' + b.name + '. They talked on the bridge until the lamps were lit.'
    ELSE a.name + ' and ' + b.name + ' met on the bridge and talked until the lamps were lit.'
  END AS text
ORDER BY key
// then
MATCH (a:Person {id: $a}), (b:Person {id: $b})
MERGE (a)-[x:LOVES]->(b) ON CREATE SET x.since = $day, x.from = $e
MERGE (b)-[y:LOVES]->(a) ON CREATE SET y.since = $day, y.from = $e
MERGE (a)-[:TRUSTS]->(b)
MERGE (b)-[:TRUSTS]->(a)
