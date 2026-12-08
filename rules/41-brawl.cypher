// On market day, someone holding a fresh grudge, or whose house has gone short, picks a fight.
// kind: brawl
// spreads: yes
MATCH (a:Person)-[g:GRUDGE]->(b:Person), (a)-[:OF]->(ha:Household)
WHERE $day % $market = 0 AND g.since < $day AND a.away IS NULL AND b.away IS NULL
  AND (NOT g.from STARTS WITH 'b' OR ha.short IS NOT NULL OR ha.closed IS NOT NULL)
  AND NOT EXISTS { MATCH (x:Event {kind: 'peace'}) WHERE x.key = a.id + '>' + b.id }
RETURN a.id + '>' + b.id AS key, a.id AS a, b.id AS b, [a.id, b.id] AS who,
  [g.from, ha.shortEvent, ha.shortFrom, ha.closedFrom] AS causes, 'wineshop' AS at, {culprit: a.id} AS props,
  a.name + ' and ' + b.name + ' came to blows outside the wine shop on market day.' AS text
ORDER BY key
// then
MATCH (a:Person {id: $a}), (b:Person {id: $b}) MERGE (b)-[g:GRUDGE]->(a) ON CREATE SET g.since = $day, g.from = $e
