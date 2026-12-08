// Two people who hold a grudge are tied together: they make peace.
// kind: mend
// spreads: yes
MATCH (t:Thread)-[:BINDS]->(a:Person), (t)-[:BINDS]->(b:Person), (a)-[g:GRUDGE]-(b)
WHERE a.id < b.id AND t.day <= $day AND a.away IS NULL AND b.away IS NULL
  AND NOT EXISTS { (:Event)-[:CAUSED_BY]->(t) }
RETURN t.id AS key, a.id AS a, b.id AS b, [a.id, b.id] AS who, [t.id] + collect(g.from) AS causes, 'teahouse' AS at,
  a.name + ' and ' + b.name + ' shared one pot of tea and let the old quarrel go.' AS text
ORDER BY key
// then
MATCH (:Person {id: $a})-[g:GRUDGE]-(:Person {id: $b}) DELETE g
