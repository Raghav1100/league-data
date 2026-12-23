"""Replays gameweeks 7 to 16 with only what was known before each deadline (real injury news from daily snapshots)."""
import json,sys,importlib.util
import numpy as np,pandas as pd
from pathlib import Path
from scipy.stats import spearmanr
ROOT=Path('/home/claude/league-data');sys.path.insert(0,str(ROOT))
import forecast as F
import shutil;shutil.copy('/tmp/fc/model_v2.json','/tmp/fc/model.json')
spec=importlib.util.spec_from_file_location('old','/tmp/fc/forecast_v2.py');O=importlib.util.module_from_spec(spec);spec.loader.exec_module(O)
rd=lambda n:json.loads((ROOT/'data'/n).read_text())
fx=rd('fixtures.json');points={g:rd(f'points/{g}.json') for g in range(1,17)};hist={int(k):v for k,v in rd('players_history.json').items()}
rows=[]
for g in range(7,17):
    s=json.load(open(f'/tmp/fc/snap/{g}.json'));clubs={str(t['id']):t['short_name'] for t in s['teams']}
    pl=[dict(id=p['id'],status=p['status'],news=p['news'],chance_of_playing_next_round=p['chance_of_playing_next_round'],code=p['code'],now_cost=p['now_cost'],selected_by_percent=p['selected_by_percent'],pos=['','GK','DEF','MID','FWD'][p['element_type']],club=clubs[str(p['team'])]) for p in s['elements'] if p['element_type']<5]
    past=[dict(f,finished=bool(f['event'] and f['event']<g)) for f in fx];pp={k:v for k,v in points.items() if k<g}
    mk={i:{w:v for w,v in h.items() if int(w)<g} for i,h in hist.items()}
    ids={p['id'] for p in pl if any(pp[w].get(str(p['id']),{}).get('minutes',0)>=60 for w in pp)};wk=list(range(g,min(g+5,17)))
    a=O.predict(ids,wk,pl,pp,past,clubs,mk,g-1,True);so=O.scale(pl,pp,past,clubs,mk,g-1)
    b=F.predict(ids,wk,pl,pp,past,clubs,mk,g-1,True);print(g,round(so,3))
    e={p['id']:p for p in s['elements']}
    for p in pl:
        i=p['id']
        if i not in ids:continue
        past_=[pp[w].get(str(i),{}).get('total_points',0) for w in pp if str(w) in mk.get(i,{str(w):1})]
        for k,w in enumerate(wk):
            rows.append(dict(g=g,k=k,el=i,pos=p['pos'],status=p['status'],y=points[w].get(str(i),{}).get('total_points',0),old=a[i,w]*so,new=b[i,w][0],big=b[i,w][1],hour=b[i,w][2],avg=np.mean(past_) if past_ else 0,ep=float(e[i]['ep_next'] or 0),own=float(e[i]['selected_by_percent']),last=pp[g-1].get(str(i),{}).get('minutes',0)))
Z=pd.DataFrame(rows);Z.to_pickle('/tmp/fc/z.pkl')
def rep(q,C,name):
    print(f'{name}: {len(q)}')
    for c in C:
        print(f"  {c:4} miss {np.sqrt(((q[c]-q.y)**2).mean()):.3f} order {q.groupby('g').apply(lambda x:spearmanr(x[c],x.y)[0],include_groups=False).mean():.3f} corr {np.corrcoef(q[c],q.y)[0,1]:.3f} bias {(q[c]-q.y).mean():+.2f} top20 {q.sort_values(['g',c],ascending=[1,0]).groupby('g').head(20).y.mean():.2f}")
C=['old','avg','ep','new'];n=Z[Z.k==0]
rep(n,C,'all');rep(n[n['last']>=60],C,'played 60 last week');rep(n[n.own>=5],C,'owned 5%+');rep(n[(n.own>=5)&(n.status=='a')],C,'owned 5%+, fit');rep(Z[(Z.k>0)&(Z.own>=5)],['old','avg','new'],'2-5 weeks ahead, owned 5%+')
for k in range(3):rep(Z[(Z.k==k)],['old','avg','new'],f'k{k}')
