// The heads of two trading houses are tied together: the houses go into partnership, and any feud between them ends.
// kind: partners
// spreads: yes
MATCH (t:Thread)-[:BINDS]->(a:Person), (t)-[:BINDS]->(b:Person), (a)-[:OF]->(ha:Household), (b)-[:OF]->(hb:Household)
WHERE a.id < b.id AND t.day <= $day AND a.away IS NULL AND b.away IS NULL
  AND NOT EXISTS { (:Event)-[:CAUSED_BY]->(t) }
  AND a.head AND b.head AND ha <> hb AND NOT ha.lane AND NOT hb.lane
RETURN t.id AS key, a.id AS a, b.id AS b, ha.id AS ha, hb.id AS hb, [a.id, b.id] AS who, [t.id] AS causes, ha.place AS at,
  CASE WHEN EXISTS { (ha)-[:FEUD]-(hb) }
    THEN a.name + ' and ' + b.name + ' buried their old quarrel over a jar of wine. From now on ' + ha.name + ' and ' + hb.name + ' stand together.'
    ELSE a.name + ' and ' + b.name + ' shook hands over a jar of wine. From now on ' + ha.name + ' and ' + hb.name + ' stand together.'
  END AS text
ORDER BY key
// then
MATCH (:Household {id: $ha})-[f:FEUD]-(:Household {id: $hb}) DELETE f;
MATCH (ha:Household {id: $ha}), (hb:Household {id: $hb})
CREATE (ha)-[:PARTNER {since: $day, from: $e}]->(hb), (hb)-[:PARTNER {since: $day, from: $e}]->(ha)
