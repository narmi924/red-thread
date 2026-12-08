// If nobody comes, the youngest gets out alone.
// kind: rescue
// spreads: yes
MATCH (e:Event) WHERE e.kind IN ['fire', 'spread'] AND e.day = $day
MATCH (h:Household) WHERE h.id = e.burned
MATCH (p:Person)-[:OF]->(h) WHERE p.away IS NULL
RETURN e.id AS key, [p.id] AS who, [e.id] AS causes, h.place AS at,
  p.name + ' got out alone, with burns on both arms.' AS text
ORDER BY p.age LIMIT 1
