import pandas as pd,numpy as np,lightgbm as lgb
from scipy.stats import poisson
from scipy.optimize import least_squares
import json
O=pd.read_csv('/tmp/odds/r/data/processed/results_with_odds.csv',low_memory=False);O=O[O.season.isin(['2022-23','2023-24','2024-25','2025-26'])]
c=[x for x in O.columns if 'avg' in x.lower() or 'b365' in x.lower()];print(c)
low={x.lower():x for x in O.columns}
g=lambda *n:next(O[low[k]] for k in n if k in low)
H,D_,A=[g('market_avg_1x2_'+k) for k in('home','draw','away')];o,u=g('market_avg_over25'),g('market_avg_under25')
K=np.arange(11);TOT=K[:,None]+K[None]
def solve(h,d,a,ov,un):
    s=1/h+1/d+1/a;ph,pa=1/h/s,1/a/s;po=1/ov/(1/ov+1/un)
    def f(x):
        M=np.outer(poisson.pmf(K,np.exp(x[0])),poisson.pmf(K,np.exp(x[1])));return [np.tril(M,-1).sum()-ph,np.triu(M,1).sum()-pa,M[TOT>2].sum()-po]
    return np.exp(least_squares(f,[.4,.1]).x)
R=[solve(*r) if np.isfinite(r).all() else (np.nan,np.nan) for r in np.c_[H,D_,A,o,u].astype(float)]
O=O.assign(lh=[r[0] for r in R],la=[r[1] for r in R]);print(O[['season','home_team','away_team','lh','la']].tail(4),O.lh.isna().mean())
nm={'Man United':'Man Utd','Tottenham':'Spurs','Sheffield United':'Sheffield Utd',"Nott'm Forest":"Nott'm Forest"}
L={}
for s in O.season.unique():
    t=pd.read_csv(f'/tmp/m/va/data/{s}/teams.csv').set_index('name').id;q=O[O.season==s];bad={x for x in q.home_team if nm.get(x,x) not in t};print(s,bad)
    m={(int(t[nm.get(r.home_team,r.home_team)]),int(t[nm.get(r.away_team,r.away_team)])):(r.lh,r.la) for r in q.itertuples() if not {r.home_team,r.away_team}&bad}
    f=pd.read_csv(f'/tmp/m/va/data/{s}/fixtures.csv')
    for r in f.itertuples():
        if (r.team_h,r.team_a) in m:L[s,r.id]=m[r.team_h,r.team_a]
import cv3lib as V
from cv3lib import X,E,N0
X=X[X.h==1].reset_index(drop=True);V.X=X
w=[L.get((a,b),(np.nan,np.nan)) for a,b in zip(X.season,X.fix)];X['ol']=[a if h else b for (a,b),h in zip(w,X.home)];X['ot']=[b if h else a for (a,b),h in zip(w,X.home)];X['ocs']=np.exp(-X.ot)
print('missing odds',X.ol.isna().mean(),'our goals v odds corr',X[['us','ol']].corr().iloc[0,1].round(3))
g=[]
def fit(tr,te,ex):
    Q=N0+ex;m=(tr.mins>=60).values;m2=((tr.mins>0)&(tr.mins<60)).values
    c=.5*V.tree(tr,te,tr.base,Q,350,m=m)+.5*V.ridge(tr,te,tr.base,ex,m);p60=V.tree(tr,te,m.astype(int),Q,600,'binary');on=V.tree(tr,te,(tr.mins>0).astype(int),Q,600,'binary');return p60*c+np.clip(on-p60,0,1)*V.tree(tr,te,tr.base,Q,150,m=m2)
for s in ['2023-24','2024-25','2025-26']:
    tr=X[X.season!=s].reset_index(drop=True);te=X[X.season==s].reset_index(drop=True);pop=((te.own>np.log(.05))&(te.m1>.6)).values
    a=fit(tr,te,E);b=fit(tr,te,E+['ol','ot','ocs']);W=(te.season+te.t.astype(str)).values
    for n,p in(('no odds',a),('odds',b)):
        top=pd.DataFrame(dict(w=W,p=p,y=te.tp)).sort_values(['w','p'],ascending=[1,0]).groupby('w').head(20).y.mean()
        print(s,n,'all',round(np.sqrt(((p-te.base)**2).mean()),4),round(np.corrcoef(p,te.base)[0,1],4),'popular',round(np.sqrt(((p-te.base)[pop]**2).mean()),4),round(np.corrcoef(p[pop],te.base[pop])[0,1],4),'top20',round(top,2),flush=True)

