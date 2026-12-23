"""One row per player per match, all seasons, then features known before each deadline."""
import pandas as pd,numpy as np,json,glob
V='/tmp/m/va/data/'
S=['2022-23','2023-24','2024-25','2025-26']
C='name element position fixture opponent_team was_home round minutes starts total_points expected_goals expected_assists expected_goals_conceded goals_scored assists saves bonus bps value selected defensive_contribution clean_sheets goals_conceded xP kickoff_time team_h_score team_a_score yellow_cards creativity threat'.split()
L=[]
for s in S:
    d=pd.read_csv(V+s+'/gws/merged_gw.csv',on_bad_lines='skip',low_memory=False)
    for c in C:
        if c not in d:d[c]=np.nan
    d=d[C].copy();fx=pd.read_csv(V+s+'/fixtures.csv').set_index('id')
    d['season']=s;d['team']=np.where(d.was_home.astype(str)=='True',d.fixture.map(fx.team_h),d.fixture.map(fx.team_a));L.append(d)
fx=json.load(open('/home/claude/league-data/data/fixtures.json'));fx=fx if isinstance(fx,list) else fx['fixtures'];FX={f['id']:f for f in fx}
import gzip
b=json.load(gzip.open('/tmp/m/fpl-snapshots/raw/2026-12-23T011212Z/bootstrap-static.json.gz'));P={p['id']:p for p in b['elements']}
R=[]
LV={g:json.load(open(f'/home/claude/league-data/data/points/{g}.json')) for g in range(1,17)}
for f in glob.glob('/tmp/m/fpl/data/2026/players/*.json'):
    for h in json.load(open(f))['history']:
        p=P.get(h['element'])
        if not p:continue
        h=dict(h);h['name']=p['first_name']+' '+p['second_name'];h['position']=['','GK','DEF','MID','FWD'][p['element_type']];h['xP']=np.nan
        v=LV[h['round']].get(str(h['element']),{});h['expected_goals']=v.get('expected_goals',0);h['expected_assists']=v.get('expected_assists',0)
        h['team']=FX[h['fixture']]['team_h' if h['was_home'] else 'team_a'];R.append(h)
d=pd.DataFrame(R);
for c in C:
    if c not in d:d[c]=np.nan
d=d[C+['team']].copy();d['season']='2026-27';L.append(d)
D=pd.concat(L,ignore_index=True)
# the 2022-23 file has no expected goals before the World Cup break, so that part is left out
D=D[~((D.season=='2022-23')&(D['round']<=15))]
D['position']=D.position.replace({'GKP':'GK','AM':'X'});D=D[D.position.isin(['GK','DEF','MID','FWD'])]
D['home']=(D.was_home.astype(str)=='True').astype(int)
for c in 'minutes starts total_points expected_goals expected_assists expected_goals_conceded goals_scored assists saves bonus bps value selected defensive_contribution xP threat creativity'.split():D[c]=pd.to_numeric(D[c],errors='coerce')
need=D.position.map({'GK':1e9,'DEF':10,'MID':12,'FWD':12});D['dc2']=np.where(D.defensive_contribution.notna(),2*(D.defensive_contribution>=need),np.nan)
D['base']=D.total_points-D.dc2.fillna(0)
D=D.drop_duplicates(['season','element','fixture'])
D.to_parquet('d.parquet') if 0 else D.to_pickle('d.pkl')
print(D.groupby('season').agg(n=('element','size'),gws=('round','nunique'),pts=('total_points','sum'),sel=('selected','max'),xpnull=('xP',lambda x:x.isna().mean())))
