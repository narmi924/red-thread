// A proposal between two houses on friendly terms is accepted: someone in one house is a friend of someone in the other,
// or the matchmaker herself is the suitor's friend.
// kind: answer
// spreads: yes
MATCH (a:Person)-[l:LOVES]->(b:Person), (a)-[:OF]->(ha:Household), (b)-[:OF]->(hb:Household)
MATCH (h:Person {head: true})-[:OF]->(hb)
WHERE l.proposed < $day AND a.away IS NULL AND b.away IS NULL
  AND NOT EXISTS { (a)-[:BETROTHED|MARRIED]-() } AND NOT EXISTS { (b)-[:BETROTHED|MARRIED]-() }
OPTIONAL MATCH (x:Person)-[:OF]->(ha), (y:Person)-[:OF]->(hb), (x)-[f:FRIEND]->(y)
OPTIONAL MATCH (m:Person {role: 'matchmaker'})-[mf:FRIEND]->(a)
WITH a, b, l, ha, hb, h, x, y, f, m, mf
WHERE f IS NOT NULL OR mf IS NOT NULL
RETURN a.id + '>' + b.id AS key, a.id AS a, b.id AS b, [h.id, b.id, a.id] AS who, [l.proposal, coalesce(f.from, mf.from)] AS causes, hb.place AS at,
  CASE WHEN f IS NOT NULL
    THEN x.name + ' spoke up for ' + a.name + ', and ' + y.name + ' listened. ' + h.name + ' said yes: ' + b.name + ' is promised to ' + a.name + '.'
    ELSE m.name + ' talked ' + h.name + ' round for her friend. ' + b.name + ' is promised to ' + a.name + '.'
  END AS text
ORDER BY key, x.id LIMIT 1
// then
MATCH (a:Person {id: $a}), (b:Person {id: $b}) CREATE (a)-[:BETROTHED {since: $day, from: $e}]->(b)
