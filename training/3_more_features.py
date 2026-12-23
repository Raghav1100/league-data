"""Extra facts on top of 2_features: rotation, rest, competition for places, last season."""
import pandas as pd,numpy as np,feat
from feat import D,OUT,POS
D=D.copy();D['ko']=pd.to_datetime(D.kickoff_time,utc=True)
def nm(s):return s.lower().strip()
# last season, by full name
V='/tmp/m/va/data/';old=pd.read_csv(V+'2021-22/gws/merged_gw.csv',on_bad_lines='skip',low_memory=False);old['season']='2021-22';old['base']=old.total_points
PS={}
for s,q in [('2022-23',old)]+[(b,D[D.season==a]) for a,b in zip(['2023-24','2024-25','2025-26'],['2024-25','2025-26','2026-27'])]:
    if s!='2022-23' or 1:
        g=q.assign(n=q.name.map(nm)).groupby('n').agg(m=('minutes','sum'),p=('base','sum'));PS[s]={n:(m/3420,p/(m/90+4)) for n,m,p in g.itertuples()}
f22=pd.read_csv(V+'2022-23/gws/merged_gw.csv',on_bad_lines='skip',low_memory=False);g=f22.assign(n=f22.name.map(nm)).groupby('n').agg(m=('minutes','sum'),p=('total_points','sum'));PS['2023-24']={n:(m/3420,p/(m/90+4)) for n,m,p in g.itertuples()}
if __name__!="__main__":raise ImportError("only the lookup is needed")
rows=[];rest=[]
for s,d in D.groupby('season'):
    maxr=int(d['round'].max());dead=set()
    if s=='2025-26':d['av']=[not OUT.get(int(r),{}).get(e,False) for r,e in zip(d['round'],d.element)]
    elif s=='2026-27':d['av']=True
    else:
        z=d[d.minutes>0].groupby('round').xP.apply(lambda x:(x<=0).mean()>.5);dead=set(z[z].index);d['av']=(d.xP>0)|d['round'].isin(dead)
    if s=='2026-27':
        import json
        sn={g:{p['id']:p['status'] in 'isun' and (p['chance_of_playing_next_round'] or 0)<=25 for p in json.load(open(f'snap/{g}.json'))['elements']} for g in range(6,18)}
        d['av']=[not sn.get(int(r),{}).get(e,False) for r,e in zip(d['round'],d.element)]
    for el,g in d.groupby('element'):
        g=g.sort_values(['round','ko']);R=g['round'].values;M=np.minimum(g.minutes.values.astype(float),90);S=g.starts.fillna(0).values;T=g.team.values;A=dict(zip(R,g.av))
        ps=PS[s].get(nm(g.name.iloc[0]),(np.nan,np.nan));pos=POS[g.position.iloc[0]]
        for t in range(3,maxr):
            k=np.searchsorted(R,t,side='right')
            if not k:continue
            age=np.arange(k)[::-1];w4=.5**(age/4);w10=.5**(age/10);sx=S[:k][::-1]
            streak=next((i for i,x in enumerate(sx) if x<1),k);ago=next((i for i,x in enumerate(sx) if x>=1),k)
            rows.append((s,el,t,int(T[k-1]),pos,(w4*M[:k]).sum()/w4.sum()/90,(w10*M[:k]).sum()/w10.sum()/90,M[k-1]/90,bool(A.get(t+1,True)),streak,ago,(sx[:5]).mean(),(M[:k]>=60)[-5:].mean(),*ps))
    f=d.groupby(['fixture']).agg(ko=('ko','first')).reset_index();tm=d[['fixture','team']].drop_duplicates().merge(f).sort_values(['team','ko'])
    tm['rest']=tm.groupby('team').ko.diff().dt.total_seconds()/86400;tm['gap']=-tm.groupby('team').ko.diff(-1).dt.total_seconds()/86400;tm['season']=s;rest.append(tm)
S=pd.DataFrame(rows,columns='season el t team pos m4_ m10_ m1_ av streak startago st5 h5 psm psp'.split())
S['a4']=S.m4_*S.av;S['abs']=(S.m10_*~S.av);S['newabs']=np.where(~S.av,np.minimum(S.m10_,S.m1_+.0),0)
k=['season','t','team','pos'];G=S.groupby(k)
S['comp']=G.a4.transform('sum')-S.a4;S['gone']=G['abs'].transform('sum')-S['abs'];S['newgone']=G.newabs.transform('sum')-S.newabs
S['ahead']=S.assign(z=np.where(S.av,S.m4_,-1)).groupby(k).z.rank(ascending=False,method='min')-1
X=pd.read_pickle('x1.pkl');n=len(X)
E='streak startago st5 h5 psm psp comp gone newgone ahead'.split()
X=X.merge(S[['season','el','t','team']+E],on=['season','el','t'],how='left')
r=pd.concat(rest);X=X.merge(r[['season','fixture','team','rest','gap']].rename(columns={'fixture':'fix'}),on=['season','fix','team'],how='left');X[['rest','gap']]=X[['rest','gap']].clip(0,15);X=X.drop(columns='team')
assert len(X)==n;X['dcera']=(X.season>='2025-26').astype(int);print(X[E+['rest','gap']].describe().round(2).to_string());X.to_pickle('x2.pkl')
