// A proposal to someone who already loves another is turned down, and the suitor turns on the rival.
// kind: answer
// spreads: yes
MATCH (a:Person)-[l:LOVES]->(b:Person)-[bc:LOVES]->(c:Person)-[:LOVES]->(b), (b)-[:OF]->(hb:Household)
WHERE l.proposed < $day AND c <> a AND b.away IS NULL AND c.away IS NULL
RETURN a.id + '>' + b.id AS key, a.id AS a, c.id AS c, [b.id, a.id] AS who, [l.proposal, bc.from] AS causes, hb.place AS at,
  b.name + ' turned down ' + a.name + '. By evening the whole street knew it was for ' + c.name + '.' AS text
ORDER BY key, c
// then
MATCH (a:Person {id: $a}), (c:Person {id: $c}) MERGE (a)-[g:GRUDGE]->(c) ON CREATE SET g.since = $day, g.from = $e
