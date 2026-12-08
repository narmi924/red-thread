// When a house burns, someone who loves or befriends one of its people runs in for the youngest. Old feuds do not survive that.
// kind: rescue
// spreads: yes
MATCH (e:Event) WHERE e.kind IN ['fire', 'spread'] AND e.day = $day
MATCH (h:Household) WHERE h.id = e.burned
MATCH (p:Person)-[:OF]->(h) WHERE p.away IS NULL
WITH e, h, p ORDER BY p.age LIMIT 1
MATCH (r:Person)-[t:LOVES|FRIEND]->(:Person)-[:OF]->(h)
WHERE r.away IS NULL AND r.age >= 14 AND NOT EXISTS { (r)-[:OF]->(h) }
RETURN e.id AS key, p.id AS p, r.id AS r, h.id AS h, [r.id, p.id] AS who, [e.id, t.from] AS causes, h.place AS at,
  r.name + ' ran into the smoke and carried ' + p.name + ' out.' AS text
ORDER BY r.id LIMIT 1
// then
MATCH (:Person {id: $r})-[:OF]->(hr:Household)-[f:FEUD]-(:Household {id: $h}) DELETE f;
MATCH (r:Person {id: $r}), (p:Person {id: $p}) MERGE (p)-[:TRUSTS]->(r) MERGE (r)-[:TRUSTS]->(p)
