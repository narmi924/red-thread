// On the twelfth night, a town that has burned hangs no lanterns.
// kind: festival
// spreads: yes
MATCH (e:Event) WHERE $day = $festival AND e.kind IN ['fire', 'spread']
WITH collect(e.id) AS fires WHERE size(fires) > 0
RETURN 'festival' AS key, [] AS who, fires AS causes, 'bridge' AS at,
  'No lanterns hung on the bridge this year. The whole town smelled of smoke.' AS text
