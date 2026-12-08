// A house that has gone a day without what it needs runs out, and stops earning.
// kind: shortage
// spreads: yes
MATCH (hd:Household), (dp:Person {head: true})-[:OF]->(hd)
WHERE hd.short IS NOT NULL AND hd.shortSince < $day AND hd.closed IS NULL
RETURN hd.id + ':' + hd.short + ':' + toString(hd.shortSince) AS key, hd.id AS hd, [dp.id] AS who, [hd.shortFrom] AS causes, hd.place AS at,
  hd.Name + ' ran out of ' + hd.short + '. ' + dp.name + ' sat in the empty shop all afternoon.' AS text
ORDER BY key
// then
MATCH (hd:Household {id: $hd}) SET hd.shortEvent = $e
