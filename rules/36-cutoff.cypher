// A carrier stops carrying for a house it feuds with, or one that did not pay it; nothing is carried at all once its own yard is shut.
// kind: cutoff
// spreads: yes
MATCH (hs:Household)-[s:SUPPLIES]->(hd:Household), (sp:Person {head: true})-[:OF]->(hs)
OPTIONAL MATCH (hs)-[f:FEUD]-(hd)
OPTIONAL MATCH (hd)-[o:OWES]->(hs) WHERE o.defaulted IS NOT NULL
WITH hs, hd, s, sp, f, o
WHERE f IS NOT NULL OR o IS NOT NULL OR hs.closed IS NOT NULL
RETURN hs.id + '>' + hd.id + ':' + s.goods AS key, hs.id AS hs, hd.id AS hd, s.goods AS goods, [sp.id] AS who,
  [f.from, o.defaulted, hs.closedFrom] AS causes, hs.place AS at,
  CASE WHEN hs.closed IS NOT NULL
    THEN 'With ' + hs.name + ' shut, no ' + s.goods + ' reached ' + hd.name + '.'
    ELSE sp.name + ' stopped carrying ' + s.goods + ' for ' + hd.name + '.'
  END AS text
ORDER BY key
// then
MATCH (:Household {id: $hs})-[s:SUPPLIES {goods: $goods}]->(hd:Household {id: $hd})
DELETE s
SET hd.short = $goods, hd.shortSince = $day, hd.shortFrom = $e
