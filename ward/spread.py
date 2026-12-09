"""The spread rule once more, in plain Python with nothing but the standard library, read straight from the raw file.
The tests check that Relate plays the same week as this, person by person and hour by hour.

usage: python spread.py <ward|school> <index case> [seconds] [delay] [away person] [away day 0-4]
prints one line per person who turns positive: id, hour, who passed it on
"""
import gzip, os, sys, collections

WORLDS = {  # file, time stamp of Monday at the first clock hour, that clock hour
    "ward": ("hospital_lyon_contacts.dat.gz", 0, 13),
    "school": ("HighSchool2013_proximity_net.csv.gz", 1385982000, 12),
}
name, index = sys.argv[1], int(sys.argv[2])
T = int(sys.argv[3]) if len(sys.argv) > 3 else 300
L = int(sys.argv[4]) if len(sys.argv) > 4 else 6
away = (int(sys.argv[5]), int(sys.argv[6])) if len(sys.argv) > 6 else None
path, origin, start = WORLDS[name]

seconds = collections.defaultdict(int)  # (hour, a, b) -> seconds together
with gzip.open(os.path.join(os.path.dirname(os.path.abspath(__file__)), path), "rt") as f:
    for line in f:
        t, i, j = map(int, line.split()[:3])
        seconds[((t - 20 - origin) // 3600, min(i, j), max(i, j))] += 20
by_hour = collections.defaultdict(list)
for (h, a, b), s in seconds.items():
    by_hour[h].append((a, b, s))
day_of = lambda h: (h + start) // 24

since, by = {index: None}, {index: None}  # since: hour turned positive (None for the index case)
for h in sorted(by_hour):
    exposure = collections.defaultdict(lambda: collections.defaultdict(int))
    for a, b, s in by_hour[h]:
        if away and day_of(h) == away[1] and away[0] in (a, b):
            continue
        for x, y in ((a, b), (b, a)):
            if x in since and y not in since and (since[x] is None or h - since[x] >= L):
                exposure[y][x] += s
    for y, src in exposure.items():
        if sum(src.values()) >= T:
            since[y] = h
            by[y] = sorted(src.items(), key=lambda kv: (-kv[1], kv[0]))[0][0]

for p in sorted(since, key=lambda p: (since[p] or 0, p)):
    print(p, since[p] or 0, by[p] if by[p] is not None else "-")
