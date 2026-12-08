// On market day, a friend of someone about to start a fight pulls them apart first.
// kind: peace
// spreads: no
MATCH (a:Person)-[g:GRUDGE]->(b:Person), (a)-[:OF]->(ha:Household), (f:Person)-[fr:FRIEND]-(x:Person)
WHERE $day % $market = 0 AND g.since < $day AND a.away IS NULL AND b.away IS NULL
  AND (NOT g.from STARTS WITH 'b' OR ha.short IS NOT NULL OR ha.closed IS NOT NULL)
  AND x IN [a, b] AND f <> a AND f <> b AND f.away IS NULL
RETURN a.id + '>' + b.id AS key, [f.id, a.id, b.id] AS who, [g.from, fr.from] AS causes, 'wineshop' AS at,
  f.name + ' stepped between ' + a.name + ' and ' + b.name + ' before the first punch, and walked ' + x.name + ' home.' AS text
ORDER BY key, f.id LIMIT 1
