// Three days sick with no herbs, and the patient dies.
// kind: death
// spreads: yes
MATCH (p:Person)-[:OF]->(hp:Household)
MATCH (k:Person {head: true})-[:OF]->(hp)
WHERE p.illness IS NOT NULL AND p.cured IS NULL AND p.away IS NULL AND p.illDay <= $day - 3
OPTIONAL MATCH (hd:Household)<-[:OF]-(d:Person {role: 'herbalist'})
OPTIONAL MATCH (hd)-[f:FEUD]-(hp)
RETURN p.id AS key, p.id AS p, [p.id, k.id] AS who, [p.illness, f.from, hd.closedFrom] AS causes, p.home AS at,
  p.name + ' died before dawn. Word of ' + p.pos + ' cough had not yet reached ' + coalesce(d.name, 'the herb shop') + '.' AS text
ORDER BY key
// then
MATCH (p:Person {id: $p}) SET p.away = 'dead'
