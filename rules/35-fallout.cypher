// When an engagement is broken, the jilted house falls out with every house it blames.
// kind: fallout
// spreads: yes
MATCH (e:Event) WHERE e.jilted IS NOT NULL AND e.day < $day
MATCH (j:Person)-[:OF]->(hj:Household) WHERE j.id = e.jilted
MATCH (x:Household) WHERE x.id IN e.blame AND x <> hj AND NOT EXISTS { (hj)-[:FEUD]-(x) }
MATCH (jh:Person {head: true})-[:OF]->(hj), (xh:Person {head: true})-[:OF]->(x)
RETURN hj.id + '/' + x.id AS key, hj.id AS hj, x.id AS hx, [jh.id, xh.id] AS who, [e.id] AS causes, x.place AS at,
  jh.name + ' and ' + xh.name + ' shouted at each other in the street. ' + hj.Name + ' and ' + x.name + ' no longer speak.' AS text
ORDER BY e.n, key
// then
MATCH (a:Household {id: $hj}), (b:Household {id: $hx}) CREATE (a)-[:FEUD {since: $day, from: $e}]->(b)
