# Pending Moderation

The dashboard for our Fantasy Premier League mini-league. It updates itself several times a day.

**The page:** https://raghav1100.github.io/league-data/

| File | What it does |
|---|---|
| `config.json` | The managers to follow, with their FPL team IDs |
| `collect.py` | Gets the data from the public FPL API and checks every score |
| `build.py` | Turns it into the tables the page draws |
| `forecast.py` | Works out expected points for the next five gameweeks |
| `model.json` | The model trained on four past seasons, used to test the forecasts fairly |
| `model_now.json` | The same model after also learning from this season, used for the forecasts |
| `retrain.py` | Teaches the model about each gameweek once it is final. Runs by itself |
| `top_managers.py` | What the top 100 and top 1,000 managers in the world did, read on the first update after each deadline |
| `experts.json` | Short summaries of what YouTubers and writers recommend. Written by hand for one gameweek, and hidden once it has passed |
| `last_season.json` | Each player’s minutes and points last season, which the model also uses |
| `training/` | How the model was trained and tested. Not part of the daily update, and the file paths need changing to run it elsewhere |
| `site/` | The web page itself |
| `data/` | The latest data, saved on every run |
| `.github/workflows/update.yml` | The schedule |

To update it by hand, open **Actions**, choose **Update league data**, then **Run workflow**.

If a finished score doesn't match the official one, the page is left as it was and the run shows a red cross.

An unofficial fan project, not connected to the Premier League. Player photos and club badges belong to their owners.
