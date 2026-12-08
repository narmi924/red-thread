// A debt falls due and the debtor cannot pay: a house bound to it by marriage, betrothal, partnership or friendship pays instead.
// kind: help
// spreads: yes
MATCH (hd:Household)-[o:OWES]->(hc:Household), (hh:Household)
WHERE o.due <= $day AND hd.silver < o.amount AND hd.closed IS NULL
  AND hh <> hc AND hh <> hd AND hh.silver >= o.amount AND hh.closed IS NULL
OPTIONAL MATCH (hh)-[k:KIN|PARTNER]->(hd)
OPTIONAL MATCH (hh)<-[:OF]-(v1:Person)-[bt:BETROTHED]-(:Person)-[:OF]->(hd)
OPTIONAL MATCH (hh)<-[:OF]-(v2:Person)-[fr:FRIEND]->(:Person)-[:OF]->(hd)
WITH hd, hc, hh, o, coalesce(k.from, bt.from, fr.from) AS tie,
  CASE WHEN k IS NOT NULL THEN null WHEN bt IS NOT NULL THEN v1 ELSE v2 END AS via
WHERE tie IS NOT NULL
MATCH (hp:Person {head: true})-[:OF]->(hh), (dp:Person {head: true})-[:OF]->(hd)
RETURN hd.id + '>' + hc.id AS key, hd.id AS hd, hc.id AS hc, hh.id AS hh, [hp.id, dp.id] AS who,
  [tie, o.from, o.called] AS causes, hc.place AS at,
  CASE WHEN via IS NULL OR via = hp THEN '' ELSE via.name + ' begged, and ' END +
  hp.name + ' paid the ' + toString(o.amount) + ' strings ' + hd.name + ' owed ' + hc.name + '. ' + hd.Name + ' now owes ' + hh.name + ' instead.' AS text
ORDER BY hh.id, via.id LIMIT 1
// then
MATCH (hd:Household {id: $hd})-[o:OWES]->(hc:Household {id: $hc}), (hh:Household {id: $hh})
SET hh.silver = hh.silver - o.amount, hc.silver = hc.silver + o.amount
CREATE (hd)-[:OWES {amount: o.amount, due: 99, since: $day, from: $e}]->(hh)
DELETE o
