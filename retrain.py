"""Teaches the forecast model about this season, after each finished gameweek.

It learns from four past seasons (training/past_seasons.npy.xz) plus every finished week of this one, all counted equally,
then saves model_now.json. "python3 retrain.py --due" only says whether there is a new gameweek to learn from.
"""
import json
import sys
from pathlib import Path

HERE = Path(__file__).parent
FIRST = 6  # injury news before the deadline is only on record from gameweek 6
read = lambda name: json.loads((HERE / name).read_text(encoding="utf-8"))


def finished():
    return max(read("data/meta.json")["settled"], default=0)


def learned():
    return read("model_now.json").get("through", 0) if (HERE / "model_now.json").exists() else 0


def this_season(last, forecast):
    """One example per player, match and distance ahead, using only what was known before each deadline."""
    players, fixtures, clubs, out = read("data/players.json"), read("data/fixtures.json"), read("data/clubs.json"), read("data/ruled_out.json")
    market = {int(k): v for k, v in read("data/players_history.json").items()}
    points = {g: read(f"data/points/{g}.json") for g in range(1, last + 1)}
    club_id = {short: int(i) for i, short in clubs.items()}
    club_of = {p["id"]: club_id[p["club"]] for p in players}
    keepers = [p["id"] for p in players if p["pos"] == "GK" and p["id"] in market]
    teams_in = {g: sum(market[i].get(str(g), {}).get("selected", 0) for i in keepers) / 2 for g in points}
    rows = []
    for upto in range(FIRST - 1, last):
        if str(upto + 1) not in out:
            continue
        gone = set(out[str(upto + 1)])
        # The news as it stood then, not as it is today.
        then = [{**p, "status": "i" if p["id"] in gone else "a", "chance_of_playing_next_round": 0 if p["id"] in gone else None} for p in players]
        form = forecast.strengths([{**f, "finished": f["finished"] and f["event"] <= upto} for f in fixtures if f["event"]], points, club_of, upto)
        squad = forecast.places(then, club_of, points, fixtures, market, upto, True)
        for p in then:
            club, i = club_of[p["id"]], str(p["id"])
            seen = forecast.matches(p, club, points, fixtures, market, upto)
            if p["id"] in gone or not any(r["minutes"] for r in seen):
                continue
            f = forecast.habits(p, seen, market, teams_in, upto)
            f.update(forecast.rivals(p, club, squad, f["m4"]))
            for g in range(upto + 1, min(upto + 5, last) + 1):
                mine = [x for x in fixtures if x["event"] == g and club in (x["team_h"], x["team_a"])]
                if len(mine) != 1 or (p["id"] in market and str(g) not in market[p["id"]]):
                    continue  # in a double gameweek the points can't be split between the matches
                x, home, s = mine[0], int(mine[0]["team_h"] == club), points[g].get(i, {})
                dc = 2 * (s.get("defensive_contribution", 0) >= forecast.DEFEND[p["pos"]])
                rows.append({**forecast.facts(f, g - upto, club, x["team_a"] if home else x["team_h"], home, form, forecast.breaks(x, club, fixtures)),
                             "base": s.get("total_points", 0) - dc, "mins": s.get("minutes", 0), "dc": dc, "tp": s.get("total_points", 0)})
    return rows


def train(last):
    import io
    import lzma
    import lightgbm as lgb
    import numpy as np
    import pandas as pd
    from sklearn.linear_model import Ridge
    import forecast

    columns = read("training/past_columns.json")
    past = pd.DataFrame(np.load(io.BytesIO(lzma.decompress((HERE / "training/past_seasons.npy.xz").read_bytes()))), columns=columns).astype(float)
    new = pd.DataFrame(this_season(last, forecast))[columns].astype(float)
    X = pd.concat([past, new], ignore_index=True)
    model = {k: forecast.PAST[k] for k in ("features", "by_position", "fill")}
    names = model["features"]
    normal = [n for n in names if n not in ("dcr", "dcera")]
    settings = dict(learning_rate=.03, num_leaves=7, min_data_in_leaf=1000, feature_fraction=.5, bagging_fraction=.7, bagging_freq=1, lambda_l2=20, verbose=-1, seed=1)

    def grow(target, use, rounds, goal="regression", keep=None, **more):
        keep = slice(None) if keep is None else keep
        return lgb.train({**settings, "objective": goal, **more}, lgb.Dataset(X[use][keep], target[keep]), rounds)

    hour, cameo = (X.mins >= 60).values, ((X.mins > 0) & (X.mins < 60)).values
    trees = {
        "full": grow(hour.astype(int), normal, 600, "binary"),
        "any": grow((X.mins > 0).astype(int).values, normal, 600, "binary"),
        "points": grow(X.base.values, normal, 350, keep=hour),
        "cameo": grow(X.base.values, normal, 150, keep=cameo),
        "haul": grow((X.tp >= 8).astype(int).values, normal + ["dcera"], 400, "binary"),
        "defence": grow(X.dc.values, normal + ["dcr"], 200, keep=((X.pos > 0) & X.dc.notna()).values, min_data_in_leaf=300),
    }

    # The straight-line half: the same facts, some of them once more for each position.
    flat = X[[n for n in normal if n != "h"]].copy()
    for n, v in model["fill"].items():
        flat[n] = flat[n].fillna(v)
    flat = flat.fillna(0)
    flat["xgi_us"] = (flat.xg14 * 5 + flat.xa14 * 3) * flat.us * flat.m4
    flat = pd.concat([flat] + [(flat[model["by_position"]].mul((X.pos == p).astype(float), axis=0)).add_prefix(str(p)) for p in range(4)], axis=1)
    mean, spread = flat.mean(), flat.std() + 1e-9
    ridge = Ridge(300).fit(((flat - mean) / spread)[hour], X.base[hour])
    weights = ridge.coef_ / spread.values
    model["line"] = {"start": round(float(ridge.intercept_ - (weights * mean.values).sum()), 5), **{k: float(f"{v:.6g}") for k, v in zip(flat.columns, weights)}}

    def plain(node, use):
        if "leaf_value" in node:
            return float(f"{node['leaf_value']:.4g}")
        return [names.index(use[node["split_feature"]]), float(f"{node['threshold']:.7g}"), int(node["default_left"]), plain(node["left_child"], use), plain(node["right_child"], use)]

    model["trees"] = {}
    for part, t in trees.items():
        dump = t.dump_model()
        model["trees"][part] = [plain(one["tree_structure"], dump["feature_names"]) for one in dump["tree_info"]]
    model.update(through=last, examples=len(X), this_season=len(new))

    # Safety check: a week more of football should only nudge the model. If it swings, something is wrong with the data.
    sample = new.sample(min(1500, len(new)), random_state=1).to_dict("records")
    before, after = ([forecast.judge(r, m)[0] for r in sample] for m in (forecast.PAST, model))
    match, shift = float(np.corrcoef(before, after)[0, 1]), float(np.mean(after) - np.mean(before))
    print(f"Learned from {len(X):,} examples, {len(new):,} of them from this season up to gameweek {last}. Agreement with the past-seasons model {match:.3f}, shift {shift:+.3f}")
    if match < .95 or abs(shift) > .3:
        sys.exit("The new model is too different, so the old one stays")
    (HERE / "model_now.json").write_text(json.dumps(model, separators=(",", ":")), encoding="utf-8")


if __name__ == "__main__":
    last = finished()
    if "--due" in sys.argv:
        print("yes" if last >= FIRST and last > learned() else "no")
    else:
        train(last)
