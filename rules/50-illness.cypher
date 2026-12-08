// A sickness written into someone's story takes hold on its day.
// kind: illness
// spreads: yes
MATCH (p:Person)-[:OF]->(hp:Household)
MATCH (k:Person {head: true})-[:OF]->(hp)
WHERE p.ill = $day AND p.away IS NULL
RETURN p.id AS key, p.id AS p, [p.id, k.id] AS who, [p.illFrom] AS causes, p.home AS at,
  p.name + "'s cough got worse. " + p.Sub + ' could not get out of bed.' AS text
ORDER BY key
// then
MATCH (p:Person {id: $p}) SET p.illness = $e, p.illDay = $day
