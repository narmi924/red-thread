// Two days after the herbs, the patient is up again.
// kind: recover
// spreads: no
MATCH (p:Person) WHERE p.cured <= $day - 2 AND p.away IS NULL
RETURN p.id AS key, [p.id] AS who, [p.cureFrom] AS causes, p.home AS at,
  p.name + ' was up again, sitting by the window and scolding everyone.' AS text
ORDER BY key
