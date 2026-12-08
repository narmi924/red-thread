// A house short for three days with little silver left shuts for good.
// kind: ruin
// spreads: yes
MATCH (hd:Household), (dp:Person {head: true})-[:OF]->(hd)
WHERE hd.short IS NOT NULL AND hd.shortSince <= $day - 3 AND hd.closed IS NULL AND hd.silver < 20
RETURN hd.id AS key, hd.id AS hd, [dp.id] AS who, [coalesce(hd.shortEvent, hd.shortFrom)] AS causes, hd.place AS at,
  hd.Name + ' put up its shutters and did not open them again.' AS text
ORDER BY key
// then
MATCH (hd:Household {id: $hd}) SET hd.closed = $day, hd.closedFrom = $e
