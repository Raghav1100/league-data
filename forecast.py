"""Expected points for the weeks ahead, using only what has already happened.

model.json was trained on every player in every match of four past seasons (see training/). It works in steps:
  1. how likely he is to play, and to play an hour or more (form, rest, rivals for his place, who is missing)
  2. how many points he would score if he does, against this opponent
  3. the two together, plus points for defensive work
A separate part gives the chance of a big score, 8 points or more. Injuries and suspensions then lower everything.
"""
import json
import math
import re
from collections import defaultdict
from datetime import date, datetime
from pathlib import Path

import ranges

LAST_SEASON = json.loads((Path(__file__).parent / "last_season.json").read_text(encoding="utf-8"))  # share of minutes, points per 90
# model.json learned from past seasons only, so it is the fair one to test on this season's weeks.
# model_now.json has also learned from this season up to the last finished gameweek (see retrain.py), and makes the forecasts.
PAST = json.loads((Path(__file__).parent / "model.json").read_text(encoding="utf-8"))
NOW = Path(__file__).parent / "model_now.json"
NOW = json.loads(NOW.read_text(encoding="utf-8")) if NOW.exists() else PAST
GOAL = {"GK": 10, "DEF": 6, "MID": 5, "FWD": 4}
ORDER = {"GK": 0, "DEF": 1, "MID": 2, "FWD": 3}
DEFEND = {"GK": 1e9, "DEF": 10, "MID": 12, "FWD": 12}  # actions needed for the 2-point defensive bonus
HOME = 1.1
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
    made, games_in, done = defaultdict(float), defaultdict(int), [f for f in fixtures if f["event"] and f["event"] <= upto and f["finished"]]
    for g in range(1, upto + 1):
        for i, s in points[g].items():
            made[g, club_of.get(int(i))] += float(s["expected_goals"])
    for f in done:
        for side in ("team_h", "team_a"):
            games_in[f["event"], f[side]] += 1
    rows = []
    for f in done:
        for us, them, goals, edge in ((f["team_h"], f["team_a"], f["team_h_score"], HOME), (f["team_a"], f["team_h"], f["team_a_score"], 1 / HOME)):
            rows.append((us, them, (.3 * goals + .7 * made[f["event"], us] / games_in[f["event"], us]) / edge, .5 ** ((upto - f["event"]) / 9)))
    mean = sum(r[2] * r[3] for r in rows) / sum(r[3] for r in rows)
    attack, defence = defaultdict(lambda: 1.0), defaultdict(lambda: 1.0)
    for _ in range(8):
        a, d = defaultdict(lambda: [4.0, 4.0]), defaultdict(lambda: [4.0, 4.0])
        for us, them, made_, w in rows:
            a[us][0] += w * made_ / mean / defence[them]
            a[us][1] += w
            d[them][0] += w * made_ / mean / attack[us]
            d[them][1] += w
        attack.update({k: v[0] / v[1] for k, v in a.items()})
        defence.update({k: v[0] / v[1] for k, v in d.items()})
    return attack, defence, mean


def matches(p, club, points, fixtures, market, upto):
    """Every match his club has played while he was there, oldest first, including the ones he missed."""
    own, out = market.get(p["id"], {}), []
    for g in range(1, upto + 1):
        n = sum(1 for f in fixtures if f["event"] == g and club in (f["team_h"], f["team_a"]))
        if not n or (own and str(g) not in own):
            continue
        s = points[g].get(str(p["id"]))
        for _ in range(n):  # in a double gameweek his totals are shared between the matches
            row = {k: float(s.get(k) or 0) / n for k in ("minutes", "starts", "total_points", "expected_goals", "expected_assists", "goals_scored", "assists",
                                                          "saves", "bonus", "bps", "threat", "creativity", "defensive_contribution")} if s else defaultdict(float)
            row["defend"] = 2 * (row["defensive_contribution"] >= DEFEND[p["pos"]])
            row["base"] = row["total_points"] - row["defend"]  # defensive points are forecast separately
            out.append(row)
    return out


def habits(p, rows, market, teams_in, upto):
    """The facts about a player that the model looks at."""
    n = len(rows)
    mins = [r["minutes"] for r in rows]
    fade = lambda half: [.5 ** ((n - 1 - i) / half) for i in range(n)]
    f = {"pos": ORDER[p["pos"]], "nmatch": n}
    for half, tag in ((1.5, "1"), (4, "4"), (10, "10")):
        w = fade(half)
        f["m" + tag] = sum(a * min(m, 90) for a, m in zip(w, mins)) / sum(w) / 90
        f["s" + tag] = sum(a * r["starts"] for a, r in zip(w, rows)) / sum(w)
    played = [r for r in rows if r["minutes"] > 0]
    c = len(played)
    for half, tag, keys in ((4, "4", {"xg": "expected_goals", "xa": "expected_assists", "pt": "base", "bps": "bps"}),
                            (14, "14", {"xg": "expected_goals", "xa": "expected_assists", "pt": "base", "bps": "bps", "g": "goals_scored", "a": "assists",
                                        "sv": "saves", "bon": "bonus", "thr": "threat", "cre": "creativity"})):
        w = [.5 ** ((c - 1 - i) / half) for i in range(c)]
        f["n" + tag] = sum(a * r["minutes"] / 90 for a, r in zip(w, played))
        for k, name in keys.items():
            f[k + tag] = sum(a * r[name] for a, r in zip(w, played)) / (f["n" + tag] + 1.5)
    f["sixty"] = sum(a * (r["minutes"] >= 60) for a, r in zip(w, played)) / sum(w)
    f["mpp"] = sum(a * min(r["minutes"], 90) for a, r in zip(w, played)) / sum(w) / 90
    f["dcr"] = sum(a * r["defend"] for a, r in zip(w, played)) / (sum(w) + 3)
    for i, k in enumerate(("l1", "l2", "l3"), 1):
        f[k] = mins[-i] / 90 if n >= i else math.nan
    began = [r["starts"] >= 1 for r in reversed(rows)]
    f["streak"] = next((i for i, x in enumerate(began) if not x), n)
    f["startago"] = next((i for i, x in enumerate(began) if x), n)
    f["st5"] = sum(r["starts"] for r in rows[-5:]) / len(rows[-5:])
    f["h5"] = sum(m >= 60 for m in mins[-5:]) / len(mins[-5:])
    f["psm"], f["psp"] = LAST_SEASON.get(str(p["code"]), (math.nan, math.nan))
    f["dcera"] = 1
    f["since"] = next(i for i, m in enumerate(reversed(mins)) if m > 0)
    f["ppg"] = sum(r["base"] for r in rows) / n
    seen = sorted((int(g), v) for g, v in market.get(p["id"], {}).items() if int(g) <= upto)
    if seen:
        cost = [v["price"] / 10 for _, v in seen]
        share = [v["selected"] / teams_in[g] for g, v in seen]
    else:
        cost, share = [p["now_cost"] / 10], [float(p["selected_by_percent"]) / 100]
    f.update(price=cost[-1], pricech=cost[-1] - cost[0], own=math.log(share[-1] + 1e-4), owntrend=math.log((share[-1] + 1e-4) / (share[max(0, len(share) - 5)] + 1e-4)))
    return f


def walk(tree, x):
    while isinstance(tree, list):
        v = x[tree[0]]
        tree = tree[3] if (tree[2] if v != v else v <= tree[1]) else tree[4]
    return tree


def places(players, club_of, points, fixtures, market, upto, news):
    """For every club and position: who else is competing for a place, and who is missing."""
    squad = defaultdict(list)
    for p in players:
        rows = matches(p, club_of[p["id"]], points, fixtures, market, upto)
        if not rows:
            continue
        mins, n = [min(r["minutes"], 90) / 90 for r in rows], len(rows)
        fade = lambda half: sum(m * .5 ** ((n - 1 - i) / half) for i, m in enumerate(mins)) / sum(.5 ** (i / half) for i in range(n))
        out = news and p["status"] in "isun" and (p["chance_of_playing_next_round"] or 0) <= 25
        squad[club_of[p["id"]], p["pos"]].append((p["id"], fade(4), fade(10), mins[-1], not out))
    return squad


def rivals(p, club, squad, own):
    others = [x for x in squad[club, p["pos"]] if x[0] != p["id"]]
    return {"comp": sum(x[1] for x in others if x[4]), "ahead": sum(1 for x in others if x[4] and x[1] > own),
            "gone": sum(x[2] for x in others if not x[4]), "newgone": sum(min(x[2], x[3]) for x in others if not x[4])}


def breaks(match, club, fixtures):
    """Days since his club's last league match, and days until its next one."""
    when = lambda f: datetime.fromisoformat(f["kickoff_time"].replace("Z", "+00:00"))
    if not match["kickoff_time"]:
        return {"rest": math.nan, "gap": math.nan}
    now = when(match)
    others = [(when(f) - now).total_seconds() / 86400 for f in fixtures if f["kickoff_time"] and f["id"] != match["id"] and club in (f["team_h"], f["team_a"])]
    return {"rest": min((-d for d in others if d < 0), default=math.nan), "gap": min((d for d in others if d > 0), default=math.nan)}


def facts(f, k, club, rival, home, form, days):
    """Everything the model is told about one player in one match, k weeks from now."""
    attack, defence, mean = form
    edge = HOME if home else 1 / HOME
    f = {**f, "h": k, "home": home, "us": mean * attack[club] * defence[rival] * edge, "them": mean * attack[rival] * defence[club] / edge,
         "att": attack[club], "def": defence[club], "oatt": attack[rival], "odef": defence[rival], **{n: min(d, 15) if d == d else d for n, d in days.items()}}
    f["cs"] = math.exp(-f["them"])
    return f


def judge(f, model):
    """Ask the model: expected points, chance of 8 or more, chance of an hour, chance of playing at all, points if he only plays a little."""
    x = [f[n] for n in model["features"]]
    ask = lambda part: sum(walk(t, x) for t in model["trees"][part])
    chance = lambda part: 1 / (1 + math.exp(-ask(part)))
    flat = {n: model["fill"].get(n, 0) if v != v else v for n, v in f.items()}
    flat["xgi_us"] = (flat["xg14"] * 5 + flat["xa14"] * 3) * flat["us"] * flat["m4"]
    flat.update({f"{f['pos']}{n}": flat[n] for n in model["by_position"]})
    line = sum(w * (1 if n == "start" else flat.get(n, 0)) for n, w in model["line"].items())
    hour, some = chance("full"), chance("any")
    points = hour * (.5 * ask("points") + .5 * line) + max(0, some - hour) * ask("cameo") + (ask("defence") if f["pos"] else 0)
    return max(0, points), chance("haul"), hour, max(some, hour), ask("cameo")


def predict(ids, weeks, players, points, fixtures, clubs, market, upto, news, model=NOW):
    club_id = {short: int(i) for i, short in clubs.items()}
    club_of = {p["id"]: club_id[p["club"]] for p in players}
    form = strengths(fixtures, points, club_of, upto)
    teams_in = {g: sum(market[p["id"]].get(str(g), {}).get("selected", 0) for p in players if p["pos"] == "GK" and p["id"] in market) / 2 for g in range(1, upto + 1)}
    squad = places(players, club_of, points, fixtures, market, upto, news)
    backs, out = {}, {}
    for p in players:
        if p["id"] not in ids:
            continue
        club = club_of[p["id"]]
        # For someone injured or banned, judge him on the weeks before he dropped out.
        until = last_played(p["id"], points, upto) if news and p["status"] in "is" else upto
        rows = matches(p, club, points, fixtures, market, until)
        f = habits(p, rows, market, teams_in, upto) if any(r["minutes"] for r in rows) else None
        if f:
            f.update(rivals(p, club, squad, f["m4"]))
        for k, g in enumerate(weeks):
            mine = [x for x in fixtures if x["event"] == g and club in (x["team_h"], x["team_a"])]
            days = [x["kickoff_time"][:10] for x in mine if x["kickoff_time"]]
            ready = available(p, k, date.fromisoformat(min(days)), backs) if news and days else 1
            total, quiet, hour, parts = 0, 1, 0, []
            if f and ready:
                for x in mine:
                    home = int(x["team_h"] == club)
                    rival = x["team_a"] if home else x["team_h"]
                    seen = facts(f, min(k + 1, 5), club, rival, home, form, breaks(x, club, fixtures))
                    got, haul, full, some, cameo = judge(seen, model)
                    total, quiet, hour = total + got, quiet * (1 - haul), max(hour, full)
                    parts.append(((ready, got, full, some, cameo), (rival, home, seen["them"])))
            out[p["id"], g] = (ready * total, ready * (1 - quiet), ready * hour, len(mine), parts)
    return out


def settled_week(points, fixtures):
    """The latest week whose matches are all finished."""
    return max(g for g in points if all(f["finished"] for f in fixtures if f["event"] == g))


def outlook(squads, weeks, players, points, fixtures, clubs, market, name):
    """Expected points for each squad, and for every player shown, with his opponents."""
    if not weeks:
        return [], {}, {}
    upto = settled_week(points, fixtures)
    full = predict(set(name), weeks, players, points, fixtures, clubs, market, upto, True)
    xp = {k: v[0] for k, v in full.items()}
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
    club_of = {p["id"]: int(next(c for c, short in clubs.items() if short == p["club"])) for p in players}
    known, ahead = ranges.learn(players, club_of, points, fixtures, upto), {}
    for i in name:
        ahead[i] = [{"gw": g, "xp": round(xp[i, g], 2), "big": round(full[i, g][1], 3), "hour": round(full[i, g][2], 3), **ranges.figures(i, who[i]["pos"], *full[i, g][3:], *full[i, g][1:3], known), "vs": [
            [clubs[str(f["team_a"])], 1] if clubs[str(f["team_h"])] == who[i]["club"] else [clubs[str(f["team_h"])], 0]
            for f in fixtures if f["event"] == g and who[i]["club"] in (clubs[str(f["team_h"])], clubs[str(f["team_a"])])]} for g in weeks]
    # Each club's attack and defence compared with the average: above 1 scores more, or concedes more, than most.
    attack, defence, _ = strengths(fixtures, points, club_of, upto)
    return rows, ahead, {short: [round(attack[int(c)], 2), round(defence[int(c)], 2)] for c, short in clubs.items()}


def backtest(players, points, fixtures, clubs, market, popular, final):
    """Replay past weeks with only the data available then, against simply using each player's average. popular(g): who to test in gameweek g."""
    miss = plain = n = 0
    for g in [g for g in final if g >= 7][-10:]:
        for (i, _), (v, *_) in predict(popular(g), [g], players, points, fixtures, clubs, market, g - 1, False, PAST).items():
            past = [points[w][str(i)]["total_points"] for w in range(1, g) if str(i) in points[w]]
            if not points[g - 1].get(str(i)) or not past:
                continue
            real = points[g].get(str(i), {}).get("total_points", 0)
            miss, plain, n = miss + (v - real) ** 2, plain + (sum(past) / len(past) - real) ** 2, n + 1
    return {"players": n, "model": round((miss / n) ** .5, 3), "average": round((plain / n) ** .5, 3)} if n else {}

def news_then(players, out):
    """Every player with the news he had at a past deadline. out: {player: [status, news, when it was added]}."""
    fit, was = {"status": "a", "news": "", "chance_of_playing_next_round": None}, []
    for p in players:
        row = out.get(str(p["id"]))
        chance = re.search(r"(\d+)% chance", row[1] or "") if row else None
        was.append({**p, **({"status": row[0], "news": row[1] or "", "chance_of_playing_next_round": int(chance[1]) if chance else 0} if row else fit)})
    return was


def range_test(players, points, fixtures, clubs, market, popular, final, absences):
    """How often three gameweeks landed inside the range, and how often a big score was said and happened.

    Uses the news known before each deadline, as the forecasts do, and only players forecast 1 or more per match. popular(g): who to test in gameweek g."""
    where, inside, hauls = {p["id"]: p["pos"] for p in players}, [], []
    scored = lambda i, g: points[g].get(str(i), {}).get("total_points", 0)
    for g in [g for g in final if g >= 7 and str(g) in absences][-10:]:
        weeks = [w for w in (g, g + 1, g + 2) if w in final]
        said = predict(popular(g), weeks, news_then(players, absences[str(g)]), points, fixtures, clubs, market, g - 1, True, PAST)
        for i in {i for i, _ in said}:
            if said[i, g][0] >= 1:
                hauls.append((said[i, g][1], scored(i, g) >= 8))
            ahead = [(round(xp, 2), ranges.figures(i, where[i], n, parts, big, hour, None)["sd"], round(hour, 3)) for xp, big, hour, n, parts in (said[i, w] for w in weeks)]
            if len(weeks) == 3 and sum(a[0] for a in ahead) >= 3:
                low, high = ranges.over_weeks(ahead)
                inside.append(low <= sum(scored(i, w) for w in weeks) <= high)
    share = lambda x: round(sum(x) / len(x), 3)
    return {**({"next3": {"tests": len(inside), "inside": share(inside)}} if inside else {}),
            **({"haul": {"tests": len(hauls), "said": share([s for s, _ in hauls]), "happened": share([h for _, h in hauls])}} if hauls else {})}
