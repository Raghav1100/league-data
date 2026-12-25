"""Collects our mini-league's data from the public Fantasy Premier League API.

The three classic steps of a data pipeline:
  1. EXTRACT    ask the API for the raw data
  2. TRANSFORM  keep only the parts the dashboard needs
  3. CHECK      rebuild every score ourselves and compare it with the official one
Then it saves everything in the data/ folder. Nothing is saved if a request fails.
"""
import json
import os
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

API = os.environ.get("FPL_API", "https://fantasy.premierleague.com/api").rstrip("/")
PAUSE = float(os.environ.get("FPL_PAUSE", "0.2"))  # seconds between requests, to be polite
HERE = Path(__file__).parent
DATA = Path(os.environ.get("FPL_DATA", HERE / "data"))
MANAGERS = json.loads((HERE / "config.json").read_text(encoding="utf-8"))["managers"]
POSITIONS = {1: "GK", 2: "DEF", 3: "MID", 4: "FWD"}


# ---------- 1. EXTRACT ----------
def get(path):
    """Fetch one address, trying up to four times before giving up."""
    for attempt in range(4):
        try:
            request = urllib.request.Request(f"{API}/{path}/", headers={"User-Agent": "Mozilla/5.0 (league-data)"})
            with urllib.request.urlopen(request, timeout=30) as reply:
                result = json.load(reply)
            time.sleep(PAUSE)
            return result
        except Exception as problem:
            print(f"  {path}: {problem} (try {attempt + 1} of 4)")
            if attempt == 3:
                raise
            time.sleep(PAUSE * 10 * 2 ** attempt)


def load(name, default):
    file = DATA / name
    return json.loads(file.read_text(encoding="utf-8")) if file.exists() else default


# ---------- 2. TRANSFORM ----------
def tidy_players(game):
    clubs = {t["id"]: t["short_name"] for t in game["teams"]}
    keep = ("id", "code", "team_code", "web_name", "now_cost", "selected_by_percent", "starts", "status", "news", "chance_of_playing_next_round",
            "transfers_in_event", "transfers_out_event")
    return [{**{k: p.get(k) for k in keep}, "club": clubs[p["team"]], "pos": POSITIONS.get(p["element_type"], "?")}
            for p in game["elements"]]


def tidy_live(live):
    """Points for everyone who played or scored, by player id."""
    out = {}
    for p in live["elements"]:
        s = p["stats"]
        if s["minutes"] or s["total_points"]:
            out[str(p["id"])] = {k: s.get(k, 0) for k in (
                "total_points", "minutes", "goals_scored", "assists", "clean_sheets", "saves", "bonus",
                "expected_goals", "expected_assists", "expected_goals_conceded", "defensive_contribution",
                "starts", "bps", "threat", "creativity")}
    return out


def tidy_history(rows):
    """Price and ownership at each gameweek's deadline."""
    out = {}
    for r in rows:
        out[str(r["round"])] = {"price": r["value"], "selected": r["selected"]}
    return out


def not_fit(players, played):
    """Why each player who isn't fit is out or doubtful: FPL's status, its news and when that news was added."""
    return {str(p["id"]): [p["status"], p["news"], p["news_added"]] for p in players if p["status"] != "a" and p["id"] in played}


# ---------- 3. CHECK ----------
def check(teams, points):
    """Each team's score should equal its players' points times their multipliers."""
    wrong = []
    for name, weeks in teams.items():
        for gw, team in weeks.items():
            ours = sum(points[gw].get(str(p["element"]), {}).get("total_points", 0) * p["multiplier"] for p in team["picks"])
            official = team["entry_history"]["points"]
            if ours != official:
                wrong.append({"manager": name, "gw": int(gw), "ours": ours, "official": official})
    return wrong


def main():
    game = get("bootstrap-static")
    fixtures = get("fixtures")
    status = get("event-status")
    started = [e for e in game["events"] if e["is_current"] or e["finished"]]
    old = load("meta.json", {})
    settled = set(old.get("settled", []))  # weeks already final and correct: no need to fetch them again

    points, teams = {}, load("teams.json", {})
    for e in started:
        gw = str(e["id"])
        have = (DATA / "points" / f"{gw}.json").exists() and all(gw in teams.get(m, {}) for m in MANAGERS)
        saved = load(f"points/{gw}.json", {})
        if e["id"] in settled and have and all("bps" in s for s in saved.values()):
            points[gw] = saved
            continue
        print("Gameweek", gw)
        points[gw] = tidy_live(get(f"event/{gw}/live"))
        for name, entry in MANAGERS.items():
            week = get(f"entry/{entry}/event/{gw}/picks")
            teams.setdefault(name, {})[gw] = {k: week[k] for k in ("active_chip", "automatic_subs", "entry_history", "picks")}

    managers = {name: {"history": get(f"entry/{entry}/history"), "transfers": get(f"entry/{entry}/transfers")}
                for name, entry in MANAGERS.items()}

    # Price and ownership history, for everyone who has started a match or been in one of our squads.
    # Goalkeepers are always included: everyone owns exactly two, so their total gives the number of teams.
    history = load("players_history.json", {})
    owned = {p["element"] for weeks in teams.values() for t in weeks.values() for p in t["picks"]}
    owned |= {t[k] for m in managers.values() for t in m["transfers"] for k in ("element_in", "element_out")}
    pool = {p["id"] for p in game["elements"] if p["id"] in owned or p["starts"] or p["element_type"] == 1}
    # A player's history only grows when his club plays, so fetch just those clubs, plus anyone new.
    done = {f["id"] for f in fixtures if f["finished"]}
    fresh_matches = done - set(old.get("matches_seen", []))
    busy = {f[side] for f in fixtures if f["id"] in fresh_matches for side in ("team_h", "team_a")}
    wanted = [p["id"] for p in game["elements"] if p["id"] in pool and (p["team"] in busy or str(p["id"]) not in history)]
    if wanted:
        print("Price and ownership for", len(wanted), "players")
        for i in wanted:
            history[str(i)] = tidy_history(get(f"element-summary/{i}")["history"])

    # Remember who was ruled out before each deadline. The last run before a deadline is the one that stays.
    ruled_out = load("ruled_out.json", {})
    for e in game["events"]:
        if e["is_next"]:
            ruled_out[str(e["id"])] = [p["id"] for p in game["elements"] if p["status"] != "a" and (p["chance_of_playing_next_round"] or 0) <= 25]

    # Why each of them was out, so an injury can be told from a suspension later. Never changed once the deadline has passed.
    absences = load("absences.json", {})
    for e in game["events"]:
        if e["is_next"] and datetime.fromisoformat(e["deadline_time"].replace("Z", "+00:00")) > datetime.now(timezone.utc):
            absences[str(e["id"])] = not_fit(game["elements"], {p["id"] for p in game["elements"] if p["minutes"]})

    wrong = check(teams, points)
    final = {e["id"] for e in started if e["finished"] and e["data_checked"]}
    bad_final = [w for w in wrong if w["gw"] in final]
    keep = ("id", "name", "deadline_time", "average_entry_score", "highest_score", "ranked_count", "finished", "data_checked", "is_current", "is_next")
    meta = {
        "matches_seen": sorted(done),
        "current_gw": max((e["id"] for e in started), default=0),
        "settled": sorted(final - {w["gw"] for w in wrong}),
        "event_status": status,
        "events": [{k: e[k] for k in keep} for e in game["events"]],
        "scores_ok": not bad_final,
        # In a week still being played, small gaps are normal until automatic substitutions are made.
        "mismatches": wrong,
    }

    # Everything arrived, so save it. Unchanged files stay identical and cause no commit.
    files = {"players.json": tidy_players(game), "teams.json": teams, "managers.json": managers, "players_history.json": history, "ruled_out.json": ruled_out, "absences.json": absences,
             "fixtures.json": [{k: f[k] for k in ("id", "event", "kickoff_time", "team_h", "team_a", "team_h_score", "team_a_score", "started", "finished", "finished_provisional")} for f in fixtures],
             "clubs.json": {t["id"]: t["short_name"] for t in game["teams"]}, "meta.json": meta,
             **{f"points/{gw}.json": p for gw, p in points.items()}}
    (DATA / "points").mkdir(parents=True, exist_ok=True)
    for name, content in files.items():
        (DATA / name).write_text(json.dumps(content, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    print(f"Checked {sum(len(w) for w in teams.values())} team scores, {len(wrong)} differ:", wrong or "all correct")
    print("Saved at", datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"))


if __name__ == "__main__":
    main()
