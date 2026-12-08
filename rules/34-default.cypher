// A debt falls due and nobody pays it.
// kind: default
// spreads: yes
MATCH (hd:Household)-[o:OWES]->(hc:Household), (dp:Person {head: true})-[:OF]->(hd), (cp:Person {head: true})-[:OF]->(hc)
WHERE o.due <= $day AND hd.silver < o.amount
RETURN hd.id + '>' + hc.id AS key, hd.id AS hd, hc.id AS hc, [dp.id, cp.id] AS who, [o.from, o.called] AS causes, hd.place AS at,
  hd.Name + ' could not pay ' + hc.name + ' the ' + toString(o.amount) + ' strings ' + CASE WHEN hd.lane THEN dp.sub ELSE 'it' END + ' owed.' AS text
ORDER BY key
// then
MATCH (:Household {id: $hd})-[o:OWES]->(:Household {id: $hc}) SET o.defaulted = $e, o.due = 99
