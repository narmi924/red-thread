// The constable hears who started a brawl or a fire. If the culprit is from a house he dines with, he looks the other way.
// kind: arrest
// spreads: yes
MATCH (c:Person {role: 'constable'})-[:HEARD]->(e:Event)
WHERE e.kind IN ['brawl', 'fire'] AND c.away IS NULL
MATCH (x:Person)-[:OF]->(:Household)<-[:OF]-(fp:Person)<-[fr:FRIEND]-(c)
WHERE x.id = e.culprit AND x.away IS NULL
RETURN e.id AS key, [c.id, x.id] AS who, [e.id, fr.from] AS causes, x.home AS at,
  c.name + ' heard who did it, and looked the other way. He dines with ' + fp.name + ' every month.' AS text
ORDER BY key
