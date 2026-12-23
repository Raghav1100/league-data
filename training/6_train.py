"""Trains the final models on four finished seasons and writes model.json. Not needed for the daily update."""
import json,re,numpy as np,pandas as pd,lightgbm as lgb
from sklearn.linear_model import Ridge
import cv3lib as V
from cv3lib import N0,E,B,lin
A=pd.read_pickle('x2.pkl');X=A[A.season!='2026-27'].reset_index(drop=True);V.X=X;Q=['h']+N0+E
m=(X.mins>=60).values;m2=((X.mins>0)&(X.mins<60)).values
fit=lambda y,q,n,obj='regression',k=None,**o:lgb.train({**B,'objective':obj,**o},lgb.Dataset(X[q][k] if k is not None else X[q],y[k] if k is not None else y),n)
M={'full':fit(m.astype(int),Q,600,'binary'),'any':fit((X.mins>0).astype(int),Q,600,'binary'),'points':fit(X.base,Q,350,k=m),'cameo':fit(X.base,Q,150,k=m2),'haul':fit((X.tp>=8).astype(int),Q+['dcera'],400,'binary')}
d=((X.season=='2025-26')&(X.pos>0)&X.dc.notna()).values;M['defence']=fit(X.dc,Q+['dcr'],200,k=d,min_data_in_leaf=300)
a=lin(X,E);mu,sd=a.mean(),a.std()+1e-9;R=Ridge(300).fit(((a-mu)/sd)[m],X.base[m]);co=R.coef_/sd.values;b0=float(R.intercept_-(co*mu.values).sum())
F=Q+['dcr','dcera'];med=X[E].median()
def tree(n,q):
    if 'leaf_value' in n:return float(f"{n['leaf_value']:.4g}")
    return [F.index(q[n['split_feature']]),float(f"{n['threshold']:.7g}"),int(n['default_left']),tree(n['left_child'],q),tree(n['right_child'],q)]
def dump(g):
    D=g.dump_model();return [tree(t['tree_structure'],D['feature_names']) for t in D['tree_info']]
json.dump({'trained_on':sorted(X.season.unique()),'features':F,'by_position':['cs','us','them','price','ppg','m1','m4','xg14','xa14','pt14','own','home'],'fill':{k:round(float(v),4) for k,v in med.items()},'line':{'start':round(b0,5),**{k:float(f'{v:.6g}') for k,v in zip(a.columns,co)}},'trees':{k:dump(g) for k,g in M.items()}},open('/home/claude/league-data/model.json','w'),separators=(',',':'))
T=A[A.season=='2026-27'].copy();P={k:g.predict(T[g.feature_name()]) for k,g in M.items()}
c=.5*P['points']+.5*R.predict((lin(T,E)-mu)/sd);T['p']=P['full']*c+np.clip(P['any']-P['full'],0,1)*P['cameo']+np.where(T.pos>0,P['defence'],0);T['ph']=P['haul'];T['p60']=P['full'];T.to_pickle('te2.pkl')
# last season's minutes and points for today's players, by their permanent code
src=open('feat2.py').read().split('if __name__')[0];ns={};exec(src,ns)
S=json.load(open('snap/17.json'))['elements'];out={}
for p in S:
    v=ns['PS']['2026-27'].get(ns['nm'](p['first_name']+' '+p['second_name']))
    if v:out[str(p['code'])]=[round(v[0],4),round(v[1],4)]
json.dump(out,open('/home/claude/league-data/last_season.json','w'),separators=(',',':'));print('last season found for',len(out),'of',len(S))
