// Someone who rents and cannot pay is put out, and leaves town.
// kind: evict
// spreads: yes
MATCH (hd:Household)-[o:OWES]->(hc:Household), (p:Person)-[:OF]->(hd), (c:Person {head: true})-[:OF]->(hc)
WHERE hd.lane AND o.defaulted IS NOT NULL AND p.away IS NULL
MATCH (d:Event {id: o.defaulted}) WHERE d.day < $day
RETURN hd.id AS key, p.id AS p, [p.id, c.id] AS who, [o.defaulted] AS causes, 'well' AS at,
  c.name + ' put ' + p.name + "'s things out in the lane. By evening " + p.sub + ' had left town.' AS text
ORDER BY key
// then
MATCH (p:Person {id: $p}) SET p.away = 'left'
