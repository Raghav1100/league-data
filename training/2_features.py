import pandas as pd,numpy as np
from collections import defaultdict
D=pd.read_pickle('d.pkl').sort_values(['season','round','kickoff_time'])
HL=[1.5,4,10]
POS={'GK':0,'DEF':1,'MID':2,'FWD':3}
def teams(d):
    """club attack/defence known after each round"""
    t=d.groupby(['round','fixture','team','home']).agg(xg=('expected_goals','sum'),opp=('opponent_team','first'),h=('team_h_score','first'),a=('team_a_score','first')).reset_index()
    t['gf']=np.where(t.home==1,t.h,t.a);t['mix']=(.3*t.gf+.7*t.xg)/np.where(t.home==1,1.1,1/1.1)
    o=t.set_index(['fixture','team']).mix;out={}
    t['against']=[o.get((f,op),np.nan) for f,op in zip(t.fixture,t.opp)];t=t.dropna(subset=['against'])
    T=t[['round','team','opp','mix','against']].values
    for r in range(int(d['round'].min())+2,int(d['round'].max())+1):
        q=T[T[:,0]<=r];w=.5**((r-q[:,0])/9);m=(w*q[:,3]).sum()/w.sum();A=defaultdict(lambda:1.);F=defaultdict(lambda:1.)
        ids=np.unique(q[:,1])
        for _ in range(8):
            nA={};nF={}
            for i in ids:
                k=q[:,1]==i;ww=w[k]
                nA[i]=(4+(ww*q[k,3]/m/np.array([F[x] for x in q[k,2]])).sum())/(4+ww.sum());nF[i]=(4+(ww*q[k,4]/m/np.array([A[x] for x in q[k,2]])).sum())/(4+ww.sum())
            A.update(nA);F.update(nF)
        out[r]=(dict(A),dict(F),m)
    return out
OUT={}
for g in range(1,38):
    z=pd.read_csv(f'ps{g}.csv',low_memory=False)
    OUT[g+1]=dict(zip(z.id,(z.status!='a')&(z.chance_of_playing_next_round.fillna(0)<=25)))
def build(season,first=4,hor=5):
    d=D[D.season==season].copy()
    dead=d[d.minutes>0].groupby('round').xP.apply(lambda x:(x<=0).mean()>.5);dead=set(dead[dead].index)
    if season=='2025-26':
        dead=set();d['xP']=[0. if OUT.get(int(r),{}).get(e,False) else 1. for r,e in zip(d['round'],d.element)]
    T=teams(d);maxr=int(d['round'].max());rows=[]
    fx=d.groupby(['round','team','fixture']).agg(opp=('opponent_team','first'),home=('home','first')).reset_index()
    FXT=defaultdict(list)
    for r,t,f,o,h in fx.values:FXT[int(r),int(t)].append((int(f),int(o),int(h)))
    totsel=d.groupby('round').selected.sum()/15
    # position averages per 90, used to steady small samples
    for el,g in d.groupby('element'):
        g=g.sort_values(['round','kickoff_time']);R=g['round'].values;pos=POS[g.position.iloc[0]]
        M=g.minutes.values.astype(float);cols={c:np.nan_to_num(g[c].values.astype(float)) for c in ['starts','base','expected_goals','expected_assists','goals_scored','assists','saves','bonus','bps','dc2','threat','creativity','total_points']}
        sixty=(M>=60).astype(float);val=g.value.values/10;sel=(g.selected.values/totsel.reindex(R).values);xP=g.xP.values;team=g.team.values
        act={(int(r),int(f)):(b,m,dc,tp) for r,f,b,m,dc,tp in zip(R,g.fixture.values,cols['base'],M,cols['dc2'],cols['total_points'])}
        xpr={}
        for r,x in zip(R,xP):xpr[int(r)]=x
        for t in range(first+(15 if season=='2022-23' else 0),maxr):
            k=np.searchsorted(R,t,side='right')
            if k==0 or M[:k].sum()==0:continue
            if t+1 in dead or xpr.get(t+1,1)<=0:continue  # ruled out before the deadline
            age=np.arange(k)[::-1];f=[pos,k]
            for hl in HL:
                w=.5**(age/hl);W=w.sum();f+=[(w*np.minimum(M[:k],90)).sum()/W/90,(w*cols['starts'][:k]).sum()/W]
            pl=M[:k]>0;ap=np.arange(pl.sum())[::-1];n=M[:k][pl]/90
            for hl in (4,14):
                w=.5**(ap/hl);N=(w*n).sum()
                f+=[N]+[(w*cols[c][:k][pl]).sum()/(N+1.5) for c in ('expected_goals','expected_assists','base','bps')]
            w=.5**(ap/14);N=(w*n).sum();f+=[(w*cols[c][:k][pl]).sum()/(N+1.5) for c in ('goals_scored','assists','saves','bonus','threat','creativity')]
            f+=[(w*sixty[:k][pl]).sum()/w.sum(),(w*np.minimum(M[:k][pl],90)).sum()/w.sum()/90]
            L=np.concatenate([[np.nan]*3,M[:k]])[-3:];f+=list(L/90)
            f+=[age[pl][-1] if pl.any() else 99,val[k-1],np.log(sel[k-1]+1e-4),np.log((sel[k-1]+1e-4)/(sel[max(0,k-4)]+1e-4)),val[k-1]-val[0],cols['base'][:k].sum()/k]
            dcr=(w*cols['dc2'][:k][pl]).sum()/(w.sum()+3)  # points per appearance, steadied later
            A,F,m=T[t];me=int(team[k-1])
            for h in range(1,hor+1):
                for fi,op,ho in FXT.get((t+h,me),[]):
                    y=act.get((t+h,fi))
                    if y is None:continue
                    hm=1.1 if ho else 1/1.1;us=m*A.get(me,1)*F.get(op,1)*hm;th=m*A.get(op,1)*F.get(me,1)/hm
                    rows.append([season,el,t,h,fi,y[0],y[1],y[2],y[3],dcr]+f+[ho,us,th,np.exp(-th),A.get(me,1),F.get(me,1),A.get(op,1),F.get(op,1)])
    return rows
N='pos nmatch m1 s1 m4 s4 m10 s10 n4 xg4 xa4 pt4 bps4 n14 xg14 xa14 pt14 bps14 g14 a14 sv14 bon14 thr14 cre14 sixty mpp l3 l2 l1 since price own owntrend pricech ppg home us them cs att def oatt odef'.split()
if __name__=='__main__':
    import sys
    X=[]
    for s in ['2022-23','2023-24','2024-25','2025-26','2026-27']:
        r=build(s);print(s,len(r),flush=True);X+=r
    pd.DataFrame(X,columns=['season','el','t','h','fix','base','mins','dc','tp','dcr']+N).to_pickle('x.pkl')
