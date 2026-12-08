// A house that has run short finds another carrier, if one carries the goods and is not feuding with it.
// kind: supplier
// spreads: no
MATCH (hd:Household), (hn:Household), (np:Person {head: true})-[:OF]->(hn)
WHERE hd.short IS NOT NULL AND hd.closed IS NULL AND hn <> hd AND hn.closed IS NULL
  AND hd.short IN hn.carries AND NOT EXISTS { (hn)-[:FEUD]-(hd) }
  AND NOT EXISTS { (hd)-[o:OWES]->(hn) WHERE o.defaulted IS NOT NULL }
OPTIONAL MATCH (hn)-[p:PARTNER|KIN]->(hd)
RETURN hd.id + '<' + hn.id + ':' + hd.short AS key, hd.id AS hd, hn.id AS hn, hd.short AS goods, [np.id] AS who,
  [hd.shortFrom, p.from] AS causes, hd.place AS at,
  np.name + ' started selling ' + hd.short + ' to ' + hd.name + '.' AS text
ORDER BY key LIMIT 1
// then
MATCH (hd:Household {id: $hd}), (hn:Household {id: $hn})
CREATE (hn)-[:SUPPLIES {goods: $goods, since: $day, from: $e}]->(hd)
REMOVE hd.short, hd.shortSince, hd.shortFrom
