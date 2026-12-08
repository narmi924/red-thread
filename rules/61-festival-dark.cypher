// No oil, no lanterns: if the lantern shop is shut, short or stripped bare, the bridge stays dark.
// kind: festival
// spreads: yes
MATCH (h:Household {id: 'lanternshop'})<-[:OF]-(m:Person {head: true})
WHERE $day = $festival AND (h.closed IS NOT NULL OR h.short IS NOT NULL OR h.seized IS NOT NULL)
RETURN 'festival' AS key, [m.id] AS who, [coalesce(h.closedFrom, h.seized, h.shortEvent, h.shortFrom)] AS causes, 'bridge' AS at,
  m.name + ' had no lanterns to sell. The bridge stayed dark on the twelfth night.' AS text
