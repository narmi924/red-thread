// Anyone else who is tied together becomes close: sworn brothers, sworn sisters, or fast friends.
// kind: friends
// spreads: no
MATCH (t:Thread)-[:BINDS]->(a:Person), (t)-[:BINDS]->(b:Person)
WHERE a.id < b.id AND t.day <= $day AND a.away IS NULL AND b.away IS NULL
  AND NOT EXISTS { (:Event)-[:CAUSED_BY]->(t) }
RETURN t.id AS key, a.id AS a, b.id AS b, [a.id, b.id] AS who, [t.id] AS causes, a.home AS at,
  CASE
    WHEN EXISTS { (a)-[:OF]->(:Household)-[:FEUD]-(:Household)<-[:OF]-(b) }
      THEN a.name + ' and ' + b.name + ' became friends in secret. Their families have not spoken in years.'
    WHEN a.sex = b.sex AND a.age >= 16 AND b.age >= 16 AND a.age <= 45 AND b.age <= 45
      THEN a.name + ' and ' + b.name + ' swore to be ' + CASE a.sex WHEN 'f' THEN 'sisters' ELSE 'brothers' END + ' under the willow.'
    ELSE a.name + ' and ' + b.name + ' became fast friends.'
  END AS text
ORDER BY key
// then
MATCH (a:Person {id: $a}), (b:Person {id: $b})
MERGE (a)-[f:FRIEND]->(b) ON CREATE SET f.since = $day, f.from = $e
MERGE (b)-[g:FRIEND]->(a) ON CREATE SET g.since = $day, g.from = $e
MERGE (a)-[:TRUSTS]->(b)
MERGE (b)-[:TRUSTS]->(a)
