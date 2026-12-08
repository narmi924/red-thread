// A debt falls due and the debtor has the silver: it pays.
// kind: paid
// spreads: no
MATCH (hd:Household)-[o:OWES]->(hc:Household), (dp:Person {head: true})-[:OF]->(hd), (cp:Person {head: true})-[:OF]->(hc)
WHERE o.due <= $day AND hd.silver >= o.amount AND hd.closed IS NULL
RETURN hd.id + '>' + hc.id AS key, hd.id AS hd, hc.id AS hc, [dp.id, cp.id] AS who, [o.from, o.called] AS causes, hc.place AS at,
  dp.name + ' paid ' + hc.name + ' the ' + toString(o.amount) + ' strings ' + dp.sub + ' owed.' AS text
ORDER BY key
// then
MATCH (hd:Household {id: $hd})-[o:OWES]->(hc:Household {id: $hc})
SET hd.silver = hd.silver - o.amount, hc.silver = hc.silver + o.amount
DELETE o
