// A debtor who cannot pay settles by promising a son or daughter to someone in the creditor's house who wants them, breaking any engagement in the way.
// kind: bargain
// spreads: yes
MATCH (hd:Household)-[o:OWES]->(hc:Household), (l:Person)-[:OF]->(hc), (m:Person)-[:OF]->(hd), (l)-[lv:LOVES]->(m),
      (dh:Person {head: true})-[:OF]->(hd)
WHERE o.due <= $day AND hd.silver < o.amount AND hd.closed IS NULL AND l.away IS NULL AND m.away IS NULL AND NOT m.head
  AND NOT EXISTS { (m)-[:MARRIED]-() } AND NOT EXISTS { (l)-[:BETROTHED|MARRIED]-() }
OPTIONAL MATCH (m)-[bt:BETROTHED]-(j:Person)
RETURN hd.id + '>' + hc.id AS key, hd.id AS hd, hc.id AS hc, l.id AS l, m.id AS m,
  [dh.id, m.id, l.id] + CASE WHEN j IS NULL THEN [] ELSE [j.id] END AS who,
  [o.from, o.called, lv.from, bt.from] AS causes, hd.place AS at,
  {jilted: j.id, blame: [hd.id, hc.id]} AS props,
  CASE WHEN j IS NULL
    THEN dh.name + ' could not pay ' + hc.name + '. To clear the debt, ' + dh.sub + ' promised ' + m.name + ' to ' + l.name + '.'
    ELSE dh.name + ' could not pay ' + hc.name + '. To clear the debt, ' + dh.sub + ' broke off ' + m.name + "'s engagement to " + j.name + ' and promised ' + m.obj + ' to ' + l.name + '.'
  END AS text
ORDER BY key LIMIT 1
// then
MATCH (:Person {id: $m})-[bt:BETROTHED]-() DELETE bt;
MATCH (l:Person {id: $l}), (m:Person {id: $m}) CREATE (l)-[:BETROTHED {since: $day, from: $e, forced: true}]->(m);
MATCH (:Household {id: $hd})-[o:OWES]->(:Household {id: $hc}) DELETE o
