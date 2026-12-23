"""What the best FPL managers in the world are doing: the current top 100 and top 1,000 overall.

FPL hides other people's teams and moves until each deadline, so this runs once, on the first update after it
(about 2,000 small requests). Only totals are saved, never anyone's name or team.
"""
import json
import sys
from collections import Counter
from concurrent.futures import ThreadPoolExecutor

from collect import DATA, get, load

GROUPS = (100, 1000)
OVERALL = 314  # the league every FPL manager is in


def one_manager(entry, gw):
    week, moves = get(f"entry/{entry}/event/{gw}/picks"), get(f"entry/{entry}/transfers")
    return week, [t for t in moves if t["event"] == gw]


def totals(rows):
    """Counts over one group of managers. A Free Hit or Wildcard rebuilds a squad, so those moves are left out of bought and sold."""
    out = {k: Counter() for k in ("owned", "started", "captain", "bought", "sold", "chips")}
    points = hits = value = made = plain = 0
    for week, moves in rows:
        chip = week["active_chip"]
        out["chips"][chip or "none"] += 1
        for p in week["picks"]:
            out["owned"][p["element"]] += 1
            out["started"][p["element"]] += p["multiplier"] > 0
            out["captain"][p["element"]] += p["multiplier"] >= 2
        h = week["entry_history"]
        points, hits, value = points + h["points"] - h["event_transfers_cost"], hits + (h["event_transfers_cost"] > 0), value + h["value"]
        if chip not in ("freehit", "wildcard"):
            plain, made = plain + 1, made + len(moves)
            out["bought"].update({t["element_in"] for t in moves})
            out["sold"].update({t["element_out"] for t in moves})
    n = len(rows)
    return {"managers": n, "no_rebuild": plain, "points": round(points / n, 1), "hits": hits, "value": round(value / n / 10, 1), "transfers": round(made / max(plain, 1), 2),
            **{k: {str(a): b for a, b in c.most_common() if b} for k, c in out.items()}}


def main():
    meta = load("meta.json", {})
    gw = meta.get("current_gw", 0)
    old = load("top_managers.json", {})
    if not gw or old.get("gw") == gw:
        print("Nothing new" if gw else "The season has not started")
        return
    ranked = []
    for page in range(1, max(GROUPS) // 50 + 1):
        ranked += [r["entry"] for r in get(f"leagues-classic/{OVERALL}/standings/?page_standings={page}&x=1")["standings"]["results"]]
    ranked = ranked[:max(GROUPS)]
    with ThreadPoolExecutor(5) as pool:
        rows = list(pool.map(lambda e: one_manager(e, gw), ranked))
    # Read before the week is final, the ranking is from before its matches, so it doesn't favor players who then scored.
    result = {"gw": gw, "fresh": gw not in meta.get("settled", []), "groups": {str(n): totals(rows[:n]) for n in GROUPS}}
    for n, g in result["groups"].items():
        if sum(g["owned"].values()) != 15 * g["managers"] or g["managers"] != int(n):
            sys.exit(f"The top {n} don't add up, so nothing was saved")
    (DATA / "top_managers.json").write_text(json.dumps(result, separators=(",", ":")), encoding="utf-8")
    print(f"Gameweek {gw}: top 100 averaged {result['groups']['100']['points']} points, top 1,000 {result['groups']['1000']['points']}")


if __name__ == "__main__":
    main()
