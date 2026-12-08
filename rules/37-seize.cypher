// A creditor who is not owed a supplier's favour takes payment in goods: everything on the shelves.
// kind: seize
// spreads: yes
MATCH (hd:Household)-[o:OWES]->(hc:Household), (cp:Person {head: true})-[:OF]->(hc), (dp:Person {head: true})-[:OF]->(hd)
WHERE o.defaulted IS NOT NULL AND NOT hd.lane AND hd.closed IS NULL AND hd.seized IS NULL
  AND NOT EXISTS { (hc)-[:SUPPLIES]->(hd) }
MATCH (d:Event {id: o.defaulted}) WHERE d.day < $day
RETURN hd.id AS key, hd.id AS hd, [cp.id, dp.id] AS who, [o.defaulted] AS causes, hd.place AS at,
  cp.name + "'s men carried off everything on " + hd.name + "'s shelves. " + dp.name + ' watched from the doorway.' AS text
ORDER BY key
// then
MATCH (h:Household {id: $hd}) SET h.seized = $e
