import pandas as pd,numpy as np,lightgbm as lgb,sys
from sklearn.linear_model import Ridge
from sklearn.metrics import log_loss,roc_auc_score
from cv2 import N0
X=pd.read_pickle('x2.pkl');X=X[X.season!='2026-27'].reset_index(drop=True)
E='streak startago st5 h5 psm psp comp gone newgone ahead rest gap'.split()
B=dict(learning_rate=.03,num_leaves=7,min_data_in_leaf=1000,feature_fraction=.5,bagging_fraction=.7,bagging_freq=1,lambda_l2=20,verbose=-1,num_threads=2,seed=1)
def lin(d,ex):
    z=d[N0+ex].copy();
    for c in ex:z[c]=z[c].fillna(X[c].median())
    z=z.fillna(0);z['xgi_us']=(z.xg14*5+z.xa14*3)*z.us*z.m4
    for p in range(4):
        i=(d.pos==p).astype(float)
        for c in ['cs','us','them','price','ppg','m1','m4','xg14','xa14','pt14','own','home']:z[f'{p}{c}']=i*z[c]
    return z
def ridge(tr,te,y,ex,m=None):
    a=lin(tr,ex);b=lin(te,ex);mu,sd=a.mean(),a.std()+1e-9;q=slice(None) if m is None else m
    return Ridge(300).fit(((a-mu)/sd)[q],y[q]).predict((b-mu)/sd)
def tree(tr,te,y,Q,n=500,obj='regression',m=None):
    q=np.ones(len(tr),bool) if m is None else m
    return lgb.train({**B,'objective':obj},lgb.Dataset(tr[Q][q],y[q]),n).predict(te[Q])
A={};O=[]
for s in ['2023-24','2024-25','2025-26']:
    tr=X[X.season!=s].reset_index(drop=True);te=X[X.season==s].reset_index(drop=True);pop=((te.own>np.log(.05))&(te.m1>.6)).values
    Q0=['h']+N0;Q=Q0+E;P={}
    P['A now']=.5*tree(tr,te,tr.base,Q0)+.5*ridge(tr,te,tr.base,[])
    P['B more facts']=.5*tree(tr,te,tr.base,Q)+.5*ridge(tr,te,tr.base,E)
    h60=(tr.mins>=60).astype(int);on=(tr.mins>0).astype(int)
    p60=tree(tr,te,h60,Q,600,'binary');pon=tree(tr,te,on,Q,600,'binary');p60b=tree(tr,te,h60,Q0,600,'binary')
    m=(tr.mins>=60).values;c60=.5*tree(tr,te,tr.base,Q,350,m=m)+.5*ridge(tr,te,tr.base,E,m)
    m2=((tr.mins>0)&(tr.mins<60)).values;csub=tree(tr,te,tr.base,Q,150,m=m2)
    P['C minutes first']=p60*c60+np.clip(pon-p60,0,1)*csub
    P['D B+C']=.5*P['B more facts']+.5*P['C minutes first']
    P['E A+C']=.5*P['A now']+.5*P['C minutes first']
    y=(te.mins>=60).astype(int);print(s,'60+ logloss old facts',round(log_loss(y,p60b),4),'new',round(log_loss(y,p60),4),'auc',round(roc_auc_score(y,p60b),4),round(roc_auc_score(y,p60),4),flush=True)
    hy=(tr.tp>=8).astype(int);ph=tree(tr,te,hy,Q+['dcera'],400,'binary')
    te['ph']=ph;te['p60']=p60
    for n,p in P.items():
        te[n]=p;o=[]
        for h in((te.h==1).values,(te.h>1).values):
            for q in(h,h&pop):o+=[np.sqrt(((p[q]-te.base[q])**2).mean()),np.corrcoef(p[q],te.base[q])[0,1]]
        A.setdefault(n,[]).append(o)
    O.append(te[['season','el','t','h','pos','base','tp','mins','own','m1','price','ph','p60']+list(P)])
print('rmse/corr: next all | next popular | later all | later popular')
for n,o in A.items():print(f'{n:16}',np.round(np.mean(o,0),4),' by season next-popular corr',[round(x[3],3) for x in o])
pd.concat(O).to_pickle('oof.pkl')
