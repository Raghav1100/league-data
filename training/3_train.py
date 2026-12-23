"""Trains the expected-points model on finished seasons and writes model.json. Not needed for the daily update."""
import json,numpy as np,pandas as pd,lightgbm as lgb
from sklearn.linear_model import Ridge
X=pd.read_pickle('/tmp/fc/x.pkl');N=list(X.columns[10:]);X=X[X.season!='2026-27']
B=dict(objective='regression',learning_rate=.03,num_leaves=7,min_data_in_leaf=1000,feature_fraction=.5,bagging_fraction=.7,bagging_freq=1,lambda_l2=20,verbose=-1,num_threads=2,seed=1)
Q=['h']+N
G=lgb.train(B,lgb.Dataset(X[Q],X.base),500)
dcx=X[(X.season=='2025-26')&(X.pos>0)&X.dc.notna()];Gd=lgb.train({**B,'min_data_in_leaf':300},lgb.Dataset(dcx[Q+['dcr']],dcx.dc),200)
CR=['cs','us','them','price','ppg','m1','m4','xg14','xa14','pt14','own','home']
def lin(d):
    z=d[N].fillna(0).copy();z['xgi_us']=(z.xg14*5+z.xa14*3)*z.us*z.m4
    for p in range(4):
        for c in CR:z[f'{p}{c}']=(d.pos==p)*z[c]
    return z
a=lin(X);mu,sd=a.mean(),a.std()+1e-9;R=Ridge(300).fit((a-mu)/sd,X.base);co=R.coef_/sd.values;b0=float(R.intercept_-(co*mu.values).sum())
def tree(n):
    if 'leaf_value' in n:return round(n['leaf_value'],5)
    return [n['split_feature'],float(f"{n['threshold']:.6g}"),int(n['default_left']),tree(n['left_child']),tree(n['right_child'])]
def dump(m):
    d=m.dump_model();assert all(t.get('missing_type','')!='Zero' for t in d['tree_info']);return [tree(t['tree_structure']) for t in d['tree_info']]
json.dump({'trained_on':sorted(X.season.unique()),'features':Q+['dcr'],'by_position':CR,'trees':dump(G),'defence_trees':dump(Gd),'line':{'start':round(b0,5),**{k:float(f'{v:.6g}') for k,v in zip(a.columns,co)}}},open('/home/claude/league-data/model.json','w'),separators=(',',':'))
Xs=pd.read_pickle('/tmp/fc/x.pkl');T=Xs[Xs.season=='2026-27'].copy()
T['p']=.5*G.predict(T[Q])+.5*R.predict((lin(T)-mu)/sd)+np.where(T.pos>0,Gd.predict(T[Q+['dcr']]),0);T.to_pickle('/tmp/fc/te.pkl')
