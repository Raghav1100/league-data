"""How far a score may land from the forecast, and how a player gets his points.

Adds three figures to each player's coming gameweek:
  sd     how far his score tends to land from the average
  quiet  chance of 0 to 3 points, in whole percent
  how    chances if he plays an hour: [goal, assist, clean sheet, defensive points], or for goalkeepers [clean sheet, save points].
         None means not known well enough, not zero.
The numbers in range_constants.json come from last season's scores, and don't change from week to week.
"""
import json
import math
from collections import defaultdict
from pathlib import Path

FIXED = json.loads((Path(__file__).parent / "range_constants.json").read_text(encoding="utf-8"))
SCORES = range(-4, 46)  # each list of chances has one number for every score from -4 to 45
NEED = {"DEF": 10, "MID": 12}  # actions needed for defensive points
FIGURES = {"xg": "expected_goals", "xa": "expected_assists", "dc": "defensive_contribution", "sv": "saves"}
FULL = 86 / 90  # how much of a match someone plays, on average, when he plays an hour or more


def whole(chance):
    return math.floor(100 * chance + .5)


def mean(chances):
    return sum(c * s for c, s in zip(chances, SCORES))


def lean(chances, target):
    """Tilt last season's scores towards high or low ones until their average is the target."""
    low, high = -2, 2
    for _ in range(40):
        t = (low + high) / 2
        out = [c * math.exp(t * s) for c, s in zip(chances, SCORES)]
        total = sum(out)
        out = [c / total for c in out]
        low, high = (t, high) if mean(out) < target else (low, t)
    return out


def scores(pos, ready, points, hour, some, cameo):
    """The chance of every score in one match: he doesn't play, plays a little, or plays an hour or more."""
    few = some - hour
    target = min(12, max(1.2, (points - few * cameo) / hour)) if hour > .005 else 3
    long, short = lean(FIXED["hour_or_more"][pos], target), FIXED["under_an_hour"][pos]
    out = [ready * (hour * a + few * b) for a, b in zip(long, short)]
    out[4] += 1 - ready * some  # 0 points
    return out


def spread(chances):
    m = mean(chances)
    return math.sqrt(sum(c * (s - m) ** 2 for c, s in zip(chances, SCORES)))


def quiet(chances, big):
    """Chance of 0 to 3 points, so that it adds up to 100 with 4 to 7 points and the chance of a big score."""
    rest = 100 - whole(round(big, 3))
    parts = [sum(chances[:6]), sum(chances[6:8]), sum(chances[8:12])]  # 1 or less, 2 to 3, 4 to 7
    total = max(1e-9, sum(parts))
    exact = [p / total * rest for p in parts]
    out = [math.floor(e) for e in exact]
    for i in sorted(range(3), key=lambda i: out[i] - exact[i])[:rest - sum(out)]:
        out[i] += 1
    return out[0] + out[1]


def learn(players, club_of, points, fixtures, upto):
    """What this season's finished weeks say about each player, and about what each opponent allows."""
    where = defaultdict(list)
    for f in fixtures:
        if f["event"] and f["event"] <= upto and f["finished"]:
            where[f["event"], f["team_h"]].append((f["team_a"], 1))
            where[f["event"], f["team_a"]].append((f["team_h"], 0))
    pos, seen, club = {p["id"]: p["pos"] for p in players}, defaultdict(list), defaultdict(lambda: defaultdict(float))
    total, minutes, made, expected = defaultdict(float), defaultdict(float), 0, 0
    for g in range(1, upto + 1):
        for i, s in points[g].items():
            i = int(i)
            if not s["minutes"] or i not in pos:
                continue
            games = where[g, club_of[i]]
            for n, (rival, home) in enumerate(games):  # in a double gameweek his totals are shared between the matches
                row = {k: float(s.get(name) or 0) / len(games) for k, name in FIGURES.items()}
                seen[i].append((g, rival, s["minutes"] / len(games), row))
                minutes[pos[i]] += s["minutes"] / len(games)
                for k, v in row.items():
                    club[g, club_of[i], n, rival, home][k] += v
                    total[pos[i], k] += v
            if games:
                made, expected = made + s["assists"], expected + float(s["expected_assists"])
    allows, at_home = defaultdict(lambda: 1.0), {}
    for k in FIGURES:
        every = [v[k] for v in club.values()]
        average = sum(every) / len(every)
        home = [v[k] for key, v in club.items() if key[4]]
        at_home[k] = min(1.2, max(1 / 1.2, sum(home) / len(home) / average))
        own, against = defaultdict(list), defaultdict(list)
        for key, v in club.items():
            own[key[1]].append(v[k])
        usual = {c: (sum(v) + 4 * average) / (len(v) + 4) for c, v in own.items()}
        for key, v in club.items():
            against[key[3]].append(v[k] / usual[key[1]])
        for c, v in against.items():
            allows[k, c] = (sum(v) + 4) / (len(v) + 4)
    return {"upto": upto, "seen": seen, "allows": allows, "home": at_home, "assists": made / max(expected, 1e-9),
            "average": {(q, k): v / max(1, minutes[q] / 90) for (q, k), v in total.items()}}


def rate(known, i, pos, k):
    """How much he makes per 90 minutes. Recent matches count more, and so do hard opponents."""
    pull, made, played = 2 if k == "dc" else 4, 0, 0
    for g, rival, minutes, row in known["seen"].get(i, []):
        weight = .5 ** ((known["upto"] - g) / 12)
        made += weight * row[k]
        played += weight * minutes / 90 * known["allows"][k, rival]
    return (made + pull * known["average"].get((pos, k), 0)) / (played + pull)


def corrected(chance, name):
    shift, stretch = FIXED[name]
    chance = min(.99, max(.003, chance))
    return 1 / (1 + math.exp(-(shift + stretch * math.log(chance / (1 - chance)))))


def ways(known, i, pos, rival, home, them):
    """How he gets there, if he plays an hour."""
    opponent = lambda k: known["allows"][k, rival] * (known["home"][k] if home else 2 - known["home"][k])
    sheet = math.exp(-them)
    sheet = whole(sheet) if sheet >= .195 else None  # smaller chances came true more often than said
    if pos == "GK":
        saves = rate(known, i, pos, "sv") * opponent("sv")
        chances = [math.exp(-saves) * saves ** n / math.factorial(n) for n in range(12)]
        return [sheet, math.floor(10 * (sum(c * (n // 3) for n, c in enumerate(chances)) + 4 * max(0, 1 - sum(chances))) + .5) / 10]
    goal = assist = defend = None
    enough = sum(m for _, _, m, _ in known["seen"].get(i, [])) >= 360
    if enough and pos != "DEF":
        goal = 1 - math.exp(-rate(known, i, pos, "xg") * opponent("xg") * FULL)
    if enough and pos != "FWD":
        assist = 1 - math.exp(-rate(known, i, pos, "xa") * opponent("xa") * FULL * known["assists"])
    if pos in NEED:
        actions = rate(known, i, pos, "dc") * opponent("dc") * FULL
        defend = .5 * math.erfc((NEED[pos] - .5 - actions) / math.sqrt(1.7 * actions + .5) / math.sqrt(2))
    if pos == "MID":
        goal, assist = (None if v is None else corrected(v, name) for v, name in ((goal, "mid_goal"), (assist, "mid_assist")))
        defend = corrected(defend, "mid_defensive")
    out = [None if v is None else whole(v) for v in (goal, assist)] + [sheet if pos != "FWD" else None, None if defend is None else whole(defend)]
    return out if any(v is not None for v in out) else None


def figures(i, pos, matches, parts, big, hour, known):
    """The new figures for one player in one gameweek. parts: what the model said about each match, empty if he is out."""
    each = [scores(pos, *said) for said, _ in parts]
    out = {"sd": round(math.sqrt(sum(spread(c) ** 2 for c in each)), 1) if each else 0}
    if matches > 1:  # not tested for two matches in a week, so only the spread
        return out
    out["quiet"] = quiet(each[0], big) if each else 100
    if known and each and whole(round(hour, 3)) > 0:
        how = ways(known, i, pos, *parts[0][1])
        if how:
            out["how"] = how
    return out


def over_weeks(weeks):
    """The range for one player over several gameweeks, from (average, spread, chance of an hour) for each."""
    total, spreads = sum(w[0] for w in weeks), [w[1] for w in weeks]
    hour, squares = sum(w[2] for w in weeks) / len(weeks), sum(s * s for s in spreads)
    link = .12 if hour < .4 else .1 if hour < .75 else .03  # one good week makes the next a little more likely
    width = .674 * math.sqrt(squares + link * (sum(spreads) ** 2 - squares))
    return math.floor(max(0, total - width) + .5), math.floor(total + width + .5)
