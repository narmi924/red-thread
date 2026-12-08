// Someone with a grudge gets their house to call in a debt from the rival's side, due in two days.
// kind: callin
// spreads: yes
MATCH (g:Person)-[gr:GRUDGE]->(x:Person), (g)-[:OF]->(hc:Household)<-[o:OWES]-(hd:Household),
      (ch:Person {head: true})-[:OF]->(hc), (dh:Person {head: true})-[:OF]->(hd)
WHERE gr.since < $day AND o.due > $day + 2 AND g.away IS NULL AND o.called IS NULL AND o.defaulted IS NULL
  AND (EXISTS { (x)-[:OF]->(hd) } OR EXISTS { (x)-[:BETROTHED]-(:Person)-[:OF]->(hd) })
RETURN hd.id + '>' + hc.id AS key, hd.id AS hd, hc.id AS hc, [g.id, ch.id, dh.id] AS who, [gr.from, o.from] AS causes, hd.place AS at,
  g.name + ' wants ' + x.name + ' to suffer. ' + ch.name + ' sent word to ' + dh.name + ': the ' + toString(o.amount) + ' strings ' + hd.name + ' owes are due in two days.' AS text
ORDER BY key
// then
MATCH (:Household {id: $hd})-[o:OWES]->(:Household {id: $hc}) SET o.due = $day + 2, o.called = $e
