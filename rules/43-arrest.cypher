// Otherwise the constable takes the culprit in: two nights for a brawl, for good for a fire.
// kind: arrest
// spreads: yes
MATCH (c:Person {role: 'constable'})-[:HEARD]->(e:Event)
WHERE e.kind IN ['brawl', 'fire'] AND c.away IS NULL
MATCH (x:Person) WHERE x.id = e.culprit AND x.away IS NULL
RETURN e.id AS key, x.id AS x, e.kind AS what, [c.id, x.id] AS who, [e.id] AS causes, 'well' AS at,
  CASE e.kind WHEN 'fire' THEN c.name + ' took ' + x.name + ' away in chains.' ELSE c.name + ' locked ' + x.name + ' up for two nights.' END AS text
ORDER BY key
// then
MATCH (x:Person {id: $x}) SET x.away = 'jailed', x.awayUntil = CASE $what WHEN 'fire' THEN 99 ELSE $day + 2 END
