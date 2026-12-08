// Five days after a betrothal comes the wedding. The two houses become family.
// kind: wedding
// spreads: yes
MATCH (a:Person)-[bt:BETROTHED]->(b:Person)
WHERE bt.since <= $day - 5 AND a.away IS NULL AND b.away IS NULL
RETURN a.id + '+' + b.id AS key, a.id AS a, b.id AS b, [a.id, b.id] AS who, [bt.from] AS causes, 'temple' AS at,
  CASE WHEN bt.forced
    THEN b.name + ' was married to ' + a.name + ' at the temple. ' + b.Sub + ' did not smile once.'
    ELSE a.name + ' and ' + b.name + ' were married at the temple. Half the street came to drink.'
  END AS text
ORDER BY key
// then
MATCH (a:Person {id: $a})-[bt:BETROTHED]->(b:Person {id: $b})
DELETE bt
CREATE (a)-[:MARRIED {since: $day, from: $e}]->(b);
MATCH (:Person {id: $a})-[:OF]->(ha:Household), (:Person {id: $b})-[:OF]->(hb:Household)
WHERE ha <> hb
CREATE (ha)-[:KIN {since: $day, from: $e}]->(hb), (hb)-[:KIN {since: $day, from: $e}]->(ha)
