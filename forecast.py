"""Expected points for the weeks ahead, using only what has already happened.

For each player: how much he is likely to play, how often he shoots, creates, saves and defends,
and how strong his next opponent is. Players with little data are pulled towards the average for their position.
"""
import math
import re
from collections import defaultdict
from datetime import date

GOAL = {"GK": 10, "DEF": 6, "MID": 5, "FWD": 4}
CLEAN = {"GK": 4, "DEF": 4, "MID": 1, "FWD": 0}
DEFEND = {"GK": 999, "DEF": 10, "MID": 12, "FWD": 12}  # actions needed for the 2-point defensive bonus
HOME = 1.12
# Current form counts most: a match this many weeks ago weighs half as much as the latest one.
PLAYER_FORM = 6
TEAM_FORM = 6
MONTHS = {m: i + 1 for i, m in enumerate("Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split())}


def last_played(i, points, upto):
    return max((g for g in range(1, upto + 1) if points[g].get(str(i), {}).get("minutes", 0)), default=upto)


def available(p, k, day, backs):
    """How likely he is to play in the k-th coming gameweek, from the game's injury and suspension news."""
    chance = p.get("chance_of_playing_next_round")
    if p["status"] == "u":
        return 0
    if p["status"] == "a" or chance is None:
        return 1
    if chance > 0:  # a doubt: use the game's own percentage now, and assume he recovers soon after
        return 1 - (1 - chance / 100) * .5 ** k
    back = re.search(r"(\d{1,2}) ([A-Z][a-z]{2})\b", p["news"] or "")
    if back and back[2] in MONTHS:
        month = MONTHS[back[2]]
        due = date(day.year + (month < day.month - 6) - (month > day.month + 6), month, int(back[1]))
        if day < due:
            return 0
        if p["status"] == "s":
            return 1
        backs[p["id"]] = backs.get(p["id"], 0) + 1  # injured players are eased back in
        return {1: .5, 2: .8}.get(backs[p["id"]], .95)
    return [0, .1, .2, .35, .5][min(k, 4)]  # no return date given



def strengths(fixtures, points, club_of, upto):
    """Attack and defence of each club compared with the average, from goals and expected goals. Recent games count more."""
    made = defaultdict(float)
    for g in range(1, upto + 1):
        for i, s in points[g].items():
            made[g, club_of.get(int(i))] += float(s["expected_goals"])
    games_in = defaultdict(int)
    done = [f for f in fixtures if f["event"] and f["event"] <= upto and f["finished"]]
    for f in done:
        games_in[f["event"], f["team_h"]] += 1
        games_in[f["event"], f["team_a"]] += 1
    rows = []
    for f in done:
        for us, them, goals, home in ((f["team_h"], f["team_a"], f["team_h_score"], 1), (f["team_a"], f["team_h"], f["team_a_score"], 0)):
            xg = made[f["event"], us] / games_in[f["event"], us]
            rows.append((us, them, (.35 * goals + .65 * xg) / (HOME if home else 1 / HOME), .5 ** ((upto - f["event"]) / TEAM_FORM)))
    mean = sum(r[2] * r[3] for r in rows) / sum(r[3] for r in rows)
    attack, defence = defaultdict(lambda: 1.0), defaultdict(lambda: 1.0)
    for _ in range(6):
        a, d = defaultdict(lambda: [5.0, 5.0]), defaultdict(lambda: [5.0, 5.0])
        for us, them, made_, w in rows:
            a[us][0] += w * made_ / mean / defence[them]
            a[us][1] += w
            d[them][0] += w * made_ / mean / attack[us]
            d[them][1] += w
        attack.update({k: v[0] / v[1] for k, v in a.items()})
        defence.update({k: v[0] / v[1] for k, v in d.items()})
    return attack, defence, mean


def rates(players, points, upto, news=False):
    """Each player's habits per 90 minutes, pulled towards the average for his position."""
    seen, by_pos = {}, defaultdict(lambda: defaultdict(float))
    for p in players:
        t = defaultdict(float)
        # For someone injured or banned, judge his usual minutes on the weeks before he dropped out.
        until = last_played(p["id"], points, upto) if news and p["status"] in "is" else upto
        for g in range(1, until + 1):
            s, w = points[g].get(str(p["id"])), .5 ** ((until - g) / PLAYER_FORM)
            recent = .5 ** ((until - g) / 2)
            t["recent"] += recent
            if not s or not s["minutes"]:
                continue
            n = s["minutes"] / 90
            t["n"] += w * n
            t["g"] += w * (.75 * float(s["expected_goals"]) + .25 * s["goals_scored"])
            t["a"] += w * (.75 * float(s["expected_assists"]) + .25 * s["assists"])
            t["s"] += w * s["saves"]
            t["b"] += w * s["bonus"]
            t["d"] += w * (s["defensive_contribution"] >= DEFEND[p["pos"]])
            t["mins"] += recent * min(s["minutes"], 90)
            t["on"] += recent
            t["hour"] += recent * (s["minutes"] >= 60)
        seen[p["id"]] = t
        for k in "ngasbd":
            by_pos[p["pos"]][k] += t[k]
    out = {}
    for p in players:
        t, avg = seen[p["id"]], by_pos[p["pos"]]
        r = {k: (t[k] + 4 * avg[k] / max(avg["n"], 1)) / (t["n"] + 4) for k in "gasbd"}
        r.update(mins=t["mins"] / t["recent"] / 90, on=t["on"] / t["recent"], hour=t["hour"] / t["recent"])
        out[p["id"]] = r
    return out


def one_game(p, r, club, rival, home, form):
    attack, defence, mean = form
    boost = attack[club] * defence[rival] * (HOME if home else 1 / HOME)
    ours, theirs = boost / attack[club], mean * attack[rival] * defence[club] * (1 / HOME if home else HOME)
    pos, m = p["pos"], r["mins"]
    total = r["on"] + r["hour"] + m * ours * (r["g"] * GOAL[pos] + r["a"] * 3)
    total += r["hour"] * math.exp(-theirs) * CLEAN[pos]
    if pos in ("GK", "DEF"):
        total -= m * max(0, theirs - .55) * .45
    return total + m * (r["s"] / 3 * (.5 + .5 * theirs / mean) + r["b"] * ours ** .5 + 2 * r["d"])


def predict(ids, weeks, players, points, fixtures, clubs, upto, news):
    club_id = {short: int(i) for i, short in clubs.items()}
    club_of = {p["id"]: club_id[p["club"]] for p in players}
    form, habit = strengths(fixtures, points, club_of, upto), rates(players, points, upto, news)
    backs = {}
    out = {}
    for p in players:
        if p["id"] not in ids:
            continue
        for k, g in enumerate(weeks):
            games = [(f["team_a"], 1) if f["team_h"] == club_of[p["id"]] else (f["team_h"], 0) for f in fixtures
                     if f["event"] == g and club_of[p["id"]] in (f["team_h"], f["team_a"])]
            days = [f["kickoff_time"][:10] for f in fixtures if f["event"] == g and f["kickoff_time"] and club_of[p["id"]] in (f["team_h"], f["team_a"])]
            ready = available(p, k, date.fromisoformat(min(days)), backs) if news and days else 1
            out[p["id"], g] = ready * sum(one_game(p, habit[p["id"]], club_of[p["id"]], rival, home, form) for rival, home in games)
    return out


def scale(players, points, fixtures, clubs, upto):
    """How far earlier forecasts ran too high or too low, so the next ones can be corrected."""
    said = got = 0
    for g in range(max(5, upto - 7), upto + 1):
        regular = {p["id"] for p in players if points[g - 1].get(str(p["id"]), {}).get("minutes", 0) >= 60}
        for (i, _), v in predict(regular, [g], players, points, fixtures, clubs, g - 1, False).items():
            said, got = said + v, got + points[g].get(str(i), {}).get("total_points", 0)
    return got / said if said else 1


def settled_week(points, fixtures):
    """The latest week whose matches are all finished."""
    return max(g for g in points if all(f["finished"] for f in fixtures if f["event"] == g))


def outlook(squads, weeks, players, points, fixtures, clubs, name):
    """Expected points for each squad, and for every player shown, with his opponents."""
    if not weeks:
        return [], {}, {}
    upto = settled_week(points, fixtures)
    fix = scale(players, points, fixtures, clubs, upto)
    xp = {k: v * fix for k, v in predict(set(name), weeks, players, points, fixtures, clubs, upto, True).items()}
    who, rows = {p["id"]: p for p in players}, []
    for m, squad in squads.items():
        for g in weeks:
            best = {q: sorted((i for i in squad if who[i]["pos"] == q), key=lambda i: -xp[i, g]) for q in GOAL}
            eleven = max((best["GK"][:1] + best["DEF"][:d] + best["MID"][:10 - d - f] + best["FWD"][:f]
                          for d in (3, 4, 5) for f in (1, 2, 3) if 2 <= 10 - d - f <= 5), key=lambda t: sum(xp[i, g] for i in t))
            captain = max(eleven, key=lambda i: xp[i, g])
            for i in squad:
                e = round(xp[i, g], 2)
                rows.append({"manager": m, "gw": g, "player": name[i], "club": who[i]["club"], "pos": who[i]["pos"], "line": "eleven" if i in eleven else "bench",
                             "captain": int(i == captain), "expected": e, "counted": round(e * (2 if i == captain else 1), 2)})
    ahead = {}
    for i in name:
        ahead[i] = [{"gw": g, "xp": round(xp[i, g], 2), "vs": [
            [clubs[str(f["team_a"])], 1] if clubs[str(f["team_h"])] == who[i]["club"] else [clubs[str(f["team_h"])], 0]
            for f in fixtures if f["event"] == g and who[i]["club"] in (clubs[str(f["team_h"])], clubs[str(f["team_a"])])]} for g in weeks]
    # Each club's attack and defence compared with the average: above 1 scores more, or concedes more, than most.
    club_of = {p["id"]: int(next(c for c, short in clubs.items() if short == p["club"])) for p in players}
    attack, defence, _ = strengths(fixtures, points, club_of, upto)
    return rows, ahead, {short: [round(attack[int(c)], 2), round(defence[int(c)], 2)] for c, short in clubs.items()}


def backtest(players, points, fixtures, clubs, shown, final):
    """Replay past weeks with only the data available then, against simply using each player's average."""
    miss = plain = n = 0
    for g in [g for g in final if g >= 7][-10:]:
        fix = scale(players, points, fixtures, clubs, g - 1)
        for (i, _), v in predict(shown, [g], players, points, fixtures, clubs, g - 1, False).items():
            past = [points[w][str(i)]["total_points"] for w in range(1, g) if str(i) in points[w]]
            if not points[g - 1].get(str(i)) or not past:
                continue
            real = points[g].get(str(i), {}).get("total_points", 0)
            miss, plain, n = miss + (v * fix - real) ** 2, plain + (sum(past) / len(past) - real) ** 2, n + 1
    return {"players": n, "model": round((miss / n) ** .5, 3), "average": round((plain / n) ** .5, 3)} if n else {}
