"""Turns the collected data into the tables the dashboard draws (site/league.json).

If a finished week's scores don't add up, it stops, and the last good page stays online.
"""
import json
from datetime import datetime, timezone
from pathlib import Path

import forecast

HERE = Path(__file__).parent
DATA = HERE / "data"
# What to keep for each player and week, under short names.
STATS = {"mins": "minutes", "g": "goals_scored", "a": "assists", "xg": "expected_goals", "xa": "expected_assists",
         "cs": "clean_sheets", "dc": "defensive_contribution", "sv": "saves", "bn": "bonus"}


def read(name):
    return json.loads((DATA / name).read_text(encoding="utf-8"))


def build():
    meta, players, teams, managers = read("meta.json"), read("players.json"), read("teams.json"), read("managers.json")
    if not meta["scores_ok"]:
        raise SystemExit(f"Scores don't match the official ones, so the page was not rebuilt: {meta['mismatches']}")
    last = meta["current_gw"]
    weeks_so_far = range(1, last + 1)
    events = {e["id"]: e for e in meta["events"]}
    final = {g for g in weeks_so_far if events[g]["finished"] and events[g]["data_checked"]}
    points = {g: read(f"points/{g}.json") for g in weeks_so_far}
    who, history = {p["id"]: p for p in players}, {int(k): v for k, v in read("players_history.json").items()}
    # Why players were out or doubtful at each deadline: {gameweek: {player: [status, news, when it was added]}}. A gameweek that isn't there is unknown.
    absences = read("absences.json") if (DATA / "absences.json").exists() else {}
    squad = {(m, g): sorted(teams[m][str(g)]["picks"], key=lambda p: p["position"]) for m in teams for g in weeks_so_far}

    # Everyone owns two goalkeepers, so all goalkeeper ownership halved is the number of teams.
    keepers = [i for i in history if who[i]["pos"] == "GK"]
    team_count = {g: sum(history[i].get(str(g), {}).get("selected", 0) for i in keepers) / 2 for g in weeks_so_far}

    def price(i, g):
        """Price at that week's deadline, in tenths of a million."""
        for week in range(g, 0, -1):
            if str(week) in history.get(i, {}):
                return who[i]["now_cost"] if week < g == last and g not in final else history[i][str(week)]["price"]
        later = [int(w) for w in history.get(i, {})]
        return history[i][str(min(later))]["price"] if later else who[i]["now_cost"]

    def owned_by(i, g):
        """Share of all managers who had him that week, in percent."""
        row = history.get(i, {}).get(str(g))
        if row and team_count[g]:
            return round(100 * row["selected"] / team_count[g], 1)
        return float(who[i]["selected_by_percent"]) if g == last else 0.0

    # Players to include: everyone with at least one start this season, and anyone we have owned.
    ours = {p["element"] for s in squad.values() for p in s} | {t[k] for m in managers.values() for t in m["transfers"] for k in ("element_in", "element_out")}
    shown = ours | {p["id"] for p in players if p["starts"] and p["id"] in history}
    # Two players can share a name. The one we owned, or the more popular one, keeps it; the other gets his club added.
    name = {}
    for i in sorted(shown, key=lambda i: (i not in ours, -float(who[i]["selected_by_percent"]), i)):
        plain, club = who[i]["web_name"], who[i]["club"]
        options = [plain, f"{plain} ({club})", f"{plain} ({club} {who[i]['pos']})", f"{plain} ({club} {i})"]
        name[i] = next(n for n in options if n not in name.values())
    about = lambda i: {"player": name[i], "club": who[i]["club"], "pos": who[i]["pos"], "price": who[i]["now_cost"] / 10}
    scored = lambda i, g: points[g].get(str(i), {}).get("total_points", 0)
    played = lambda i, g: int(points[g].get(str(i), {}).get("minutes", 0) > 0)

    stat = lambda i, g, k: round(float(points[g].get(str(i), {}).get(k, 0)), 2) if k.startswith("expected") else points[g].get(str(i), {}).get(k, 0)

    # One line per player, with a value for each week, to keep the file small. The page unpacks it.
    t_players = [{**about(i), "pts": [scored(i, g) for g in weeks_so_far], "played": [played(i, g) for g in weeks_so_far],
                  "cost": [price(i, g) / 10 for g in weeks_so_far], "owned": [owned_by(i, g) for g in weeks_so_far],
                  **{short: [stat(i, g, full) for g in weeks_so_far] for short, full in STATS.items()}, "news": who[i]["news"] or "", "status": who[i]["status"], "absent": {g: out[str(i)] for g, out in absences.items() if str(i) in out}} for i in sorted(shown)]

    t_picks, t_weeks = [], []
    for m in teams:
        rank = {w["event"]: w for w in managers[m]["history"]["current"]}
        run = 0
        for g in weeks_so_far:
            week, total = teams[m][str(g)], 0
            for p in squad[m, g]:
                i, got = p["element"], scored(p["element"], g) * p["multiplier"]
                total += got
                t_picks.append({"manager": m, "gw": g, "slot": p["position"], **about(i), "mult": p["multiplier"],
                                "role": "captain" if p["is_captain"] else "vice" if p["is_vice_captain"] else "",
                                "pts": scored(i, g), "got": got, "owned": owned_by(i, g)})
            entry = rank.get(g, week["entry_history"])
            hit = entry["event_transfers_cost"]
            run += total - hit
            if g in final and run != entry["total_points"]:
                raise SystemExit(f"{m}'s total after gameweek {g} is {run}, but the game says {entry['total_points']}")
            t_weeks.append({"manager": m, "gw": g, "points": total - hit, "hit": hit, "total": run, "chip": week["active_chip"] or "",
                            "overallRank": entry["overall_rank"], "average": events[g]["average_entry_score"], "highest": events[g]["highest_score"],
                            "value": entry["value"] / 10, "bank": entry["bank"] / 10, "final": int(g in final)})

    t_transfers, t_holdings, t_moves = ledger(managers, squad, t_weeks, last, name, who, price, scored)

    # The squad each of us carries into the next week. A Free Hit squad goes back at the deadline.
    chip = {(w["manager"], w["gw"]): w["chip"] for w in t_weeks}
    carried = {m: [p["element"] for p in squad[m, last - 1 if chip[m, last] == "freehit" and last > 1 else last]] for m in teams}
    upcoming = [e["id"] for e in meta["events"] if e["id"] > last][:5]
    t_forecast, ahead, strength = forecast.outlook(carried, upcoming, players, points, read("fixtures.json"), read("clubs.json"), history, name)
    by_name = {n: i for i, n in name.items()}
    for row in t_players:
        row["next"] = ahead.get(by_name[row["player"]], [])

    # Test the forecast on players people actually pick.
    # Only those who were already popular before the week tested: a big score makes a player popular, so later weeks would give the answer away.
    popular = lambda g: {i for i in history if any(owned_by(i, w) >= 8 for w in range(1, g))}
    # The accuracy line also leaves out anyone who has never started a match: he is only shown because one of us owned him.
    started = {p["id"] for p in players if p["starts"]}
    past = players, points, read("fixtures.json"), read("clubs.json"), history
    # What the world's top managers did in the last finished week, what everyone is doing now, and this week's expert views.
    top, crowd, experts = outside(name, who, upcoming, team_count[last])
    league = {
        "info": {"last": last, "final": sorted(final), "built": datetime.now(timezone.utc).isoformat(timespec="minutes"),
                 "events": [{"id": e["id"], "deadline": e["deadline_time"]} for e in meta["events"]],
                 "strength": strength, "absentWeeks": sorted(int(g) for g in absences), "top": top, "crowd": crowd, "experts": experts, "trained": forecast.NOW.get("through", 0), "codes": {name[i]: who[i]["code"] for i in shown}, "clubs": {p["club"]: p["team_code"] for p in players}, "test": {**forecast.backtest(*past, lambda g: popular(g) & started, sorted(final)), **forecast.range_test(*past, popular, sorted(final), absences)}},
        "picks": t_picks, "players": t_players, "weeks": t_weeks, "transfers": t_transfers,
        "holdings": t_holdings, "priceMoves": t_moves, "forecast": t_forecast,
    }
    return league


def outside(name, who, upcoming, total_managers):
    top = {}
    if (DATA / "top_managers.json").exists():
        saved = read("top_managers.json")
        top = {"gw": saved["gw"], "fresh": saved.get("fresh", False), "groups": {}}
        for size, g in saved["groups"].items():
            n, m = g["managers"], max(g["no_rebuild"], 1)  # bought and sold leave out squads rebuilt with a chip
            pct = lambda key, over: {name[int(i)]: round(100 * v / over, 1) for i, v in g[key].items() if int(i) in name}
            top["groups"][size] = {"points": g["points"], "transfers": g["transfers"], "hits": g["hits"], "chips": g["chips"],
                                   "owned": pct("owned", n), "captain": pct("captain", n), "bought": pct("bought", m), "sold": pct("sold", m)}
    # FPL hides the moves for the coming week, so estimate them: a manager's players are assumed to be sold at the rate
    # everyone who owns them is selling this week, and that money to go where everyone's is going.
    # Tested on gameweek 16: it named 6 of the 8 players the top 1,000 sold most, and 4 of the 8 they bought most.
    for g in top.get("groups", {}).values():
        sell = {n: g["owned"].get(n, 0) * min(1, who[i].get("transfers_out_event", 0) / max(1, total_managers * float(who[i]["selected_by_percent"]) / 100)) for i, n in name.items()}
        want = {n: who[i].get("transfers_in_event", 0) * (1 - g["owned"].get(n, 0) / 100) for i, n in name.items()}
        scale = sum(sell.values()) / max(1, sum(want.values()))
        g["selling"] = {n: round(v, 1) for n, v in sell.items() if v >= .1}
        g["buying"] = {n: round(v * scale, 1) for n, v in want.items() if v * scale >= .1}
    crowd = {n: [who[i].get("transfers_in_event", 0), who[i].get("transfers_out_event", 0)] for i, n in name.items()}
    file = HERE / "experts.json"
    views = json.loads(file.read_text(encoding="utf-8")) if file.exists() else {}
    experts = views["experts"] if upcoming and views.get("gw") == upcoming[0] else []  # last week's opinions are never shown
    return top, crowd, [{**e, **{k: [p for p in e[k] if p in name.values()] for k in ("buy", "wait", "sell")}} for e in experts]


def ledger(managers, squad, t_weeks, last, name, who, price, scored):
    """Follow each player from purchase to sale, so points and value can be credited to transfers."""
    chip = {(w["manager"], w["gw"]): w["chip"] for w in t_weeks}
    worth = {(w["manager"], w["gw"]): w["value"] for w in t_weeks}
    transfers, spells = [], []
    for m in managers:
        have = lambda g: {p["element"] for p in squad[m, g]}
        held = {i: (1, price(i, 1)) for i in have(1)}
        base = have(1)
        for g in range(2, last + 1):
            # Within one week only the final swaps count: A to B to C becomes A to C.
            swaps = []
            for t in sorted((t for t in managers[m]["transfers"] if t["event"] == g), key=lambda t: t["time"]):
                earlier = next((s for s in swaps if s["in"] == t["element_out"]), None)
                if earlier:
                    earlier["in"], earlier["paid"] = t["element_in"], t["element_in_cost"]
                else:
                    swaps.append({"out": t["element_out"], "got": t["element_out_cost"], "in": t["element_in"], "paid": t["element_in_cost"]})
            # A player sold and bought back in the same week never left, so join up the swaps around him.
            for i in {s["out"] for s in swaps} & {s["in"] for s in swaps}:
                a, b = next(s for s in swaps if s["out"] == i), next(s for s in swaps if s["in"] == i)
                swaps.remove(a)
                if a is not b:
                    b["in"], b["paid"] = a["in"], a["paid"]
            borrowed = chip[m, g] == "freehit"
            if {s["out"] for s in swaps} != base - have(g) or {s["in"] for s in swaps} != have(g) - base:
                raise SystemExit(f"{m}'s transfers in gameweek {g} don't explain his squad")
            for s in swaps:
                transfers.append({"manager": m, "gw": g, "out": name[s["out"]], "outPrice": s["got"] / 10, "outPts": scored(s["out"], g),
                                  "in": name[s["in"]], "inPrice": s["paid"] / 10, "inPts": scored(s["in"], g), "swing": scored(s["in"], g) - scored(s["out"], g),
                                  "ids": (s["out"], s["in"]), "borrowed": borrowed})
                if not borrowed:
                    bought, cost = held.pop(s["out"])
                    spells.append((m, s["out"], bought, cost, g, s["got"]))
                    held[s["in"]] = (g, s["paid"])
            if not borrowed:
                base = have(g)
        spells += [(m, i, bought, cost, None, price(i, last)) for i, (bought, cost) in held.items()]

    holdings, moves = [], []
    for n, (m, i, bought, cost, sold, end) in enumerate(spells):
        before = cost
        for g in range(bought, (sold or last) + 1):
            now = end if g == sold else price(i, g)
            moves.append({"manager": m, "spell": n, "player": name[i], "gw": g, "price": now / 10, "change": round((now - before) / 10, 1)})
            before = now
        holdings.append({"manager": m, "spell": n, "player": name[i], "club": who[i]["club"], "pos": who[i]["pos"], "bought": bought, "cost": cost / 10,
                         "sold": sold, "exit": end / 10, "change": round((end - cost) / 10, 1), "priceNow": price(i, last) / 10,
                         "afterSale": round((price(i, last) - price(i, sold)) / 10, 1) if sold else None})
    for t in transfers:
        out, _ = t.pop("ids")
        t["inEnd"] = t["outEnd"] = None
        t["stillOwned"] = 0
        if not t.pop("borrowed"):
            spell = next(h for h in holdings if h["manager"] == t["manager"] and h["player"] == t["in"] and h["bought"] == t["gw"])
            t.update(inEnd=spell["exit"], outEnd=price(out, (spell["sold"] or last + 1) - (1 if spell["sold"] is None else 0)) / 10, stillOwned=int(spell["sold"] is None))
    for m in managers:
        run = 100
        for g in range(1, last + 1):
            run += sum(r["change"] for r in moves if r["manager"] == m and r["gw"] == g)
            if abs(run - worth[m, g]) > .01 and chip[m, g] != "freehit":
                print(f"  note: {m}'s squad value in gameweek {g} works out at {run:.1f}, the game says {worth[m, g]:.1f}")
    return transfers, holdings, moves


if __name__ == "__main__":
    league = build()
    (HERE / "site").mkdir(exist_ok=True)
    (HERE / "site" / "league.json").write_text(json.dumps(league, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("Built up to gameweek", league["info"]["last"], "| forecast test:", league["info"]["test"])
