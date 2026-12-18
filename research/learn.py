"""Small, auditable regularized classifiers with subject-held-out calibration.
All preprocessing, imputation and calibration are fitted on the training split.
Dependencies: numpy. The deployed model contains only aggregate parameters.
"""
import numpy as np
import hashlib, json

def sigmoid(z):
    return 1/(1+np.exp(-np.clip(z,-38,38)))
def logit(x):
    return np.log(np.clip(x,1e-6,1-1e-6)/np.clip(1-x,1e-6,1))
def sec_hash(n):
    return hashlib.sha256(('GW3-person-'+str(n)).encode()).digest()
def group_folds(groups,strata=None,k=5):
    ug,idx=np.unique(groups,return_index=True)
    s=np.zeros(len(ug)) if strata is None else strata[idx]
    m={}; offset=0
    for cls in np.unique(s):
        for i,g in enumerate(sorted(ug[s==cls], key=sec_hash)): m[g]=(i+offset)%k
        offset=(i+offset+1)%k
    return np.array([m[g] for g in groups])
def fit(X,y,penalty=.09,w=None):
    if w is None:w=np.ones(len(y))
    w=w/w.sum()
    ix=np.isfinite(X)
    denom=(ix.T@w).clip(1e-12)
    mu=(np.where(ix,X,0).T@w)/denom
    dx=np.where(ix,X-mu,0)
    sd=np.sqrt(((dx*dx).T@w)/denom).clip(1.e-6)
    z=np.clip(dx/sd,-3,3)
    z=np.c_[z,np.ones(len(X))]
    if np.ndim(penalty)==0:
        reg=np.full(len(mu)+1,penalty,dtype=float)
    else:
        reg=np.r_[penalty,0.]
    reg[-1]=1e-8
    beta=np.zeros(len(mu)+1)
    beta[-1]=logit(y@w)
    for _ in range(16):
        p=sigmoid(z@beta)
        grad=z.T@(w*(p-y))+reg*beta
        h=(z.T*(w*p*(1-p)))@z+np.diag(reg)
        step=np.linalg.solve(h,grad)
        beta-=step
        if np.max(abs(step))<1e-8:break
    return dict(mean=mu,sd=sd,weights=beta[:-1],bias=beta[-1])
def raw(m,x):
    z=np.where(np.isfinite(x),(x-m['mean'])/m['sd'],0)
    return np.clip(z,-3,3)@m['weights']+m['bias']
def calibrate(logits,y,wt):
    # OOF Platt scaling with mild shrinkage toward a constant log-odds.
    if np.std(logits)<1e-6:
        return 0.,float(logit(np.average(y,weights=wt)))
    lr=fit(logits[:,None],y,penalty=.008,w=wt)
    scale=float(lr['weights'][0]/lr['sd'][0])
    if scale<=0:return 0.,float(logit(np.average(y,weights=wt)))
    shift=float(lr['bias']-scale*lr['mean'][0])
    return scale,shift
def auc(y,p):
    y=np.array(y,int)
    if min(y.sum(),len(y)-y.sum())==0:return None
    _,ids,counts=np.unique(p,return_inverse=True,return_counts=True)
    ranks=(counts.cumsum()-.5*(counts-1))[ids]
    n=y.sum()
    return float((ranks[y==1].sum()-n*(n+1)/2)/(n*(len(y)-n)))
def metrics(y,p,baseline=None):
    if baseline is None:baseline=np.full(len(y),y.mean())
    y=np.asarray(y);p=np.asarray(p);pos=y==1
    rate=lambda a:float(np.mean(a)) if len(a) else None
    bins=np.minimum((p*10).astype(int),9)
    bs=[]
    for b in np.unique(bins):
        s=bins==b
        bs.append(dict(bin=int(b),n=int(s.sum()),p=rate(p[s]),observed=rate(y[s])))
    return dict(n=len(y),positive=int(pos.sum()),accuracy=rate((p>=.5)==pos),falsePositive=rate(p[~pos]>=.5),miss=rate(p[pos]<.5),
                auc=auc(y,p),brier=rate((y-p)**2),baseBrier=rate((baseline-y)**2),baselineAccuracy=rate((baseline>=.5)==pos),
                ece=sum(v['n']*abs(v['p']-v['observed']) for v in bs)/len(y),bins=bs)
def cross(X,y,g,fold,keys,penalty=.09,w=None,verbose=False,bootstrap=0,eligible=None):
    # Distinct folds are selected before any model sees data. Additional inner
    # fits make OOF calibration independent of each outer test partition.
    if w is None:w=np.ones(len(y))
    if eligible is None:eligible=np.ones(len(y),bool)
    use=np.asarray(eligible,dtype=bool)
    assert X.shape==(len(y),len(keys)) and len(fold)==len(y)
    assert all(np.unique(fold[g==i]).size==1 for i in np.unique(g))
    assert use.shape==y.shape and all(len(set(y[use & (fold!=i)]))==2 for i in set(fold))
    fset=sorted(set(fold)); logits=np.zeros(len(y));pred=np.zeros(len(y));prior=np.zeros(len(y))
    inner={}
    for i in fset:
        tr=fold!=i
        te=~tr
        prior[te]=np.average(y[tr & use],weights=w[tr & use])
        m=fit(X[tr],y[tr],penalty,w[tr]);logits[te]=raw(m,X[te])
        for j in fset:
            if j<=i:continue
            sub=tr & (fold!=j)
            mm=fit(X[sub],y[sub],penalty,w[sub])
            inner[(i,j)]=(raw(mm,X[fold==i]),raw(mm,X[fold==j]))
    for i in fset:
        ii=np.zeros(len(y))
        for j in fset:
            if i==j:continue
            ii[fold==j]=inner[(min(i,j),max(i,j))][int(i<j)]
        tr=fold!=i
        a,b=calibrate(ii[tr&use],y[tr&use],w[tr&use])
        pred[~tr]=sigmoid(logits[~tr]*a+b)
    a,b=calibrate(logits[use],y[use],w[use])
    m=fit(X,y,penalty,w)
    m['keys']=list(keys)
    m['weights']=m['weights']*a
    m['bias']=m['bias']*a+b
    m['calibration']=[a,b]
    m['trainingGroups']=len(np.unique(g))
    m['trainingClips']=len(y)
    allPred=pred.copy()
    y,g,pred,prior,fold=[z[use] for z in [y,g,pred,prior,fold]]
    m['groups']=len(np.unique(g))
    m['metrics']=metrics(y,pred,prior)
    m['folds']=[dict(groups=len(np.unique(g[fold==i])),**metrics(y[fold==i],pred[fold==i],prior[fold==i])) for i in fset]
    if bootstrap:
        sample=np.random.default_rng(7765)
        blocks=[np.flatnonzero(g==j) for j in np.unique(g)]
        out=[]
        for _ in range(bootstrap):
            ids=np.concatenate([blocks[i] for i in sample.integers(len(blocks),size=len(blocks))])
            aa=auc(y[ids],pred[ids])
            if aa is not None:out.append((aa, np.mean((pred[ids]>=.5)==y[ids]),np.mean((pred[ids]-y[ids])**2-(prior[ids]-y[ids])**2)))
        m['groupBootstrap95']=np.quantile(out,[.025,.975],axis=0)
    if verbose:
        print(len(y),len(keys),{k:round(v,4) for k,v in m['metrics'].items() if k in ['auc','accuracy','brier','baseBrier','falsePositive','miss']},round(a,3))
    return m,allPred
def plain(obj):
    if isinstance(obj,np.ndarray):return plain(obj.tolist())
    if isinstance(obj,dict):return {k:plain(v) for k,v in obj.items()}
    if isinstance(obj,(list,tuple)):return [plain(v) for v in obj]
    if isinstance(obj,(np.bool_,bool)):return bool(obj)
    if isinstance(obj,(np.integer,int)):return int(obj)
    if isinstance(obj,(float,np.floating)):return float('%.10g'%obj)
    return obj
def dump(x,path):
    path.write_text(json.dumps(plain(x),ensure_ascii=False,separators=(',',':'),allow_nan=False),encoding='utf8')

