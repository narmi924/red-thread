// Two friends from feuding houses, given a couple of days, talk their families round.
// kind: reconcile
// spreads: yes
MATCH (a:Person)-[fr:FRIEND]->(b:Person), (a)-[:OF]->(ha:Household)-[f:FEUD]-(hb:Household)<-[:OF]-(b)
WHERE a.id < b.id AND fr.since > 0 AND fr.since <= $day - 2 AND a.away IS NULL AND b.away IS NULL
RETURN ha.id + '~' + hb.id AS key, ha.id AS ha, hb.id AS hb, [a.id, b.id] AS who, [fr.from, f.from] AS causes, ha.place AS at,
  a.name + ' and ' + b.name + ' talked their families round. ' + ha.Name + ' and ' + hb.name + ' are speaking again.' AS text
ORDER BY key LIMIT 1
// then
MATCH (:Household {id: $ha})-[f:FEUD]-(:Household {id: $hb}) DELETE f
