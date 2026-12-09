// A flu-like infection, played over the real contacts one clock hour at a time ($t).
// Someone who is not positive turns positive in hour $t if, within that hour, their contact with people who can
// pass it on adds up to $seconds or more. The index case can pass it on from the first hour; anyone else from
// $delay hours after the hour they turned positive. Once positive, always positive. Everyone who turns positive
// in the same hour does so together. The one who passed it on is the contagious person they spent longest with
// that hour (the lower id on a tie).
MATCH (y:Person)-[c:CONTACT {t: $t}]-(x:Person)
WHERE y.positive_t IS NULL AND c.away IS NULL
  AND x.positive_t IS NOT NULL AND (x.index_case OR x.positive_t <= $t - $delay)
WITH y, x, c.seconds AS s
ORDER BY s DESC, x.id
WITH y, sum(s) AS exposure, collect(x)[0] AS src, max(s) AS longest
WHERE exposure >= $seconds
SET y.positive_t = $t
CREATE (y)-[:CAUGHT_FROM {t: $t, seconds: longest, exposure: exposure}]->(src)
