// A debt falls due that cannot be paid, but someone on the creditor's side is a friend of the debtor's house, or promised to marry into it: it can wait.
// kind: mercy
// spreads: yes
MATCH (hd:Household)-[o:OWES]->(hc:Household), (c:Person)-[fr:FRIEND|BETROTHED]-(d:Person),
      (c)-[:OF]->(hc), (d)-[:OF]->(hd)
MATCH (ch:Person {head: true})-[:OF]->(hc)
WHERE o.due <= $day AND hd.silver < o.amount AND c.away IS NULL
RETURN hd.id + '>' + hc.id AS key, hd.id AS hd, hc.id AS hc, [c.id, d.id, ch.id] AS who, [fr.from, o.from, o.called] AS causes, hd.place AS at,
  CASE WHEN c = ch
    THEN ch.name + ' gave ' + hd.name + ' until spring to pay. ' + d.name + CASE type(fr) WHEN 'FRIEND' THEN ' is ' + ch.pos + ' friend.' ELSE ' is to marry into ' + hc.name + '.' END
    ELSE c.name + ' talked ' + ch.name + ' round: ' + hd.name + ' can pay in spring, for ' + d.name + "'s sake." END AS text
ORDER BY key, c.id LIMIT 1
// then
MATCH (:Household {id: $hd})-[o:OWES]->(:Household {id: $hc}) SET o.due = $day + 30
