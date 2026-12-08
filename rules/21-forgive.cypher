// Family does not owe family, and partners do not owe partners: debts between them are torn up.
// kind: forgive
// spreads: yes
MATCH (hd:Household)-[o:OWES]->(hc:Household)-[k:KIN|PARTNER]->(hd), (ch:Person {head: true})-[:OF]->(hc)
RETURN hd.id + '>' + hc.id AS key, hd.id AS hd, hc.id AS hc, [ch.id] AS who, [k.from, o.from] AS causes, hc.place AS at,
  ch.name + ' tore up the ' + toString(o.amount) + ' strings ' + hd.name + ' owed. ' + CASE type(k) WHEN 'KIN' THEN 'Family does not owe family.' ELSE 'Partners do not owe partners.' END AS text
ORDER BY key
// then
MATCH (:Household {id: $hd})-[o:OWES]->(:Household {id: $hc}) DELETE o
