// Someone who has long loved another, and is not loved back, sends the matchmaker with a proposal.
// kind: proposal
// spreads: yes
MATCH (a:Person)-[l:LOVES]->(b:Person), (a)-[:OF]->(ha:Household), (b)-[:OF]->(hb:Household), (m:Person {role: 'matchmaker'})
WHERE l.propose <= $day AND l.proposed IS NULL AND a.away IS NULL AND b.away IS NULL AND m.away IS NULL
  AND NOT EXISTS { (b)-[:LOVES]->(a) }
  AND NOT EXISTS { (a)-[:BETROTHED|MARRIED]-() } AND NOT EXISTS { (b)-[:BETROTHED|MARRIED]-() }
RETURN a.id + '>' + b.id AS key, a.id AS a, b.id AS b, [a.id, b.id, m.id] AS who, [l.from] AS causes, hb.place AS at,
  m.name + ' carried a proposal from ' + ha.name + ' to ' + hb.name + ': ' + a.name + ' asks for ' + b.name + '.' AS text
ORDER BY key
// then
MATCH (:Person {id: $a})-[l:LOVES]->(:Person {id: $b}) SET l.proposed = $day, l.proposal = $e
