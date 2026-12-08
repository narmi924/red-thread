// Otherwise the bridge fills with lanterns, and this season's newlyweds hang the first ones.
// kind: festival
// spreads: yes
MATCH (b:Event {id: 'b15'}) WHERE $day = $festival
OPTIONAL MATCH (w:Event {kind: 'wedding'})
WITH b, collect(w.id) AS ws
RETURN 'festival' AS key, [] AS who, [b.id] + ws AS causes, 'bridge' AS at,
  'Lanterns filled the bridge on the twelfth night.' + CASE size(ws) WHEN 0 THEN '' ELSE ' The newlyweds hung the first ones.' END AS text
