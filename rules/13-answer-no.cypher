// Otherwise the answer is a polite no.
// kind: answer
// spreads: yes
MATCH (a:Person)-[l:LOVES]->(b:Person), (b)-[:OF]->(hb:Household), (a)-[:OF]->(ha:Household)
WHERE l.proposed < $day AND a.away IS NULL AND b.away IS NULL
RETURN a.id + '>' + b.id AS key, [b.id, a.id] AS who, [l.proposal] AS causes, hb.place AS at,
  b.name + ' sent ' + ha.name + ' a polite no.' AS text
ORDER BY key
