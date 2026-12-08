// The herbalist comes once the news reaches him, unless his house is shut or feuding with the patient's.
// kind: cure
// spreads: no
MATCH (p:Person)-[:OF]->(hp:Household) WHERE p.illness IS NOT NULL AND p.cured IS NULL AND p.away IS NULL
MATCH (d:Person {role: 'herbalist'})-[h:HEARD]->(e:Event), (d)-[:OF]->(hd:Household)
WHERE e.id = p.illness AND d.away IS NULL AND hd.closed IS NULL AND NOT EXISTS { (hd)-[:FEUD]-(hp) }
RETURN p.id AS key, p.id AS p, [d.id, p.id] AS who, [e.id] AS causes, p.home AS at,
  d.name + ' brought bitter herbs for ' + p.name + ' and sat with ' + p.obj + ' until dawn.' AS text
ORDER BY key
// then
MATCH (p:Person {id: $p}) SET p.cured = $day, p.cureFrom = $e
