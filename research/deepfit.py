"""Participant-disjoint neural / linear experiment. Never export sample rows.
Run extract.py --deep first. Temporary caches stay under derived/.
"""
from pathlib import Path
import hashlib, json, itertools, sys, time, os
import numpy as np
from datasets import ROOT
from training import id_audio
from learn import fit,raw,calibrate,group_folds,metrics,sigmoid,dump,logit,plain
from fit_all import PENALTY,describe,sample_weights
from points import CDIR,N,EXPECTED,SIZE
from selection import candidates
import deepnet

MODES=['idFull','idFusion','idFaceSpeech','idMotion','idVisual','idFace','idAudio']
SIZES=[(53,24,True),(37,16,True),(27,11,True),(53,24,False),(37,16,False),(27,11,False),(0,0,True)]
BRANCH=dict(zip(MODES,SIZES))
def read(name):return json.loads((ROOT/name).read_text(encoding='utf8'))
def digest(path):return hashlib.sha256(path.read_bytes()).hexdigest()
def stamp():
    names=['deepfit.py','deepnet.py','learn.py','training.py','fit_all.py','selection.py','datasets.py',
           'selection.json','models.json','audio.csv','meta.csv','derived/deep-windows.json','derived/landmark_source.json']
    return hashlib.sha256(''.join(digest(ROOT/name) for name in names).encode()).hexdigest()

class Data:
    def __init__(self):
        info=read('derived/landmark_source.json')
        assert info['md5']==EXPECTED and info['bytes']==SIZE and info['frames']==647871
        self.landmarks=read('derived/deep-windows.json')
        assert len(self.landmarks['windows'])==1568 and self.landmarks['blocks']==N
        assert len(self.landmarks['keys'])==53
        self.voice,self.y,self.g,self.side,self.q=id_audio()
        self.bank=candidates(list(self.voice))
        self.selection=read('selection.json')
        self.fold=group_folds(self.g,self.side)
        self.reference=read('models.json')
        self.vectors={}
        assert self.selection['chosen']=='differences'
        assert set(self.reference)==set(MODES)
        assert all(len(set(self.fold[self.g==u]))==1 for u in set(self.g))
        self.source=stamp()
    def view(self,part):
        if part not in self.vectors:
            spatial=np.full((len(self.y),53),np.nan)
            seq=np.full((len(self.y),12,24),np.nan)
            for k,r in self.landmarks['windows'].items():
                d=r[part]
                if not d:continue
                i=int(k)
                spatial[i]=[d['vector'].get(j,np.nan) for j in self.landmarks['keys']]
                a=np.array(d['series'])
                assert np.isfinite(a).all() and a.shape[0]==12
                first=0 if d['eyes'] else 11
                seq[i,:,first:first+a.shape[1]]=a
            self.vectors[part]=spatial,seq
        return self.vectors[part]
    def matrix(self,mode,family,part='center'):
        d,s,a=BRANCH[mode]
        keys=self.landmarks['keys'][:d]+(self.bank[family] if a else [])
        x,t=self.view(part)
        x=x[:,:d];t=t[:,:,:s]
        if a:x=np.column_stack([x]+[self.voice[j] for j in self.bank[family]])
        eligible=np.isfinite(x).all(axis=1)
        assert np.array_equal(eligible,np.isfinite(t).all(axis=(1,2)))
        return x,t,keys,eligible

def scale(oof,y,w):
    # Constrain each slope to be nonnegative. The small convex problem is
    # solved over its faces, including the constant prior as a boundary.
    width=oof.shape[1]
    if width==1:
        a,b=calibrate(oof[:,0],y,w)
        return np.array([a,b])
    w=w/w.sum();prior=logit(y@w)
    best=np.r_[np.zeros(width),prior]
    bestloss=float(np.logaddexp(0,prior)-(y@w)*prior)
    for n in range(1,width+1):
        for idx in itertools.combinations(range(width),n):
            cols=oof[:,idx]
            if np.any(cols.std(axis=0)<1.e-6):continue
            model=fit(cols,y,penalty=.008,w=w)
            a=model['weights']/model['sd']
            if min(a)<0:continue
            b=model['bias']-model['mean']@a
            z=np.clip((cols-model['mean'])/model['sd'],-3.,3.)@model['weights']+model['bias']
            loss=w@(np.logaddexp(0,z)-y*z)+.004*np.sum(model['weights']**2)
            if loss<bestloss:
                bestloss=loss;best[:]=0;best[list(idx)]=a;best[-1]=b
    return best

def calibration(scores,y,w):
    n=scores.shape[1]
    indexes={'linear':[0],'dense':[1],'deep':list(range(1,n)),'mixed':list(range(n))}
    if n>2:indexes['temporal']=[2]
    result={}
    for name,idx in indexes.items():
        row=scale(scores[:,idx],y,w)
        m=np.zeros(n+1);m[idx]=row[:-1];m[-1]=row[-1]
        result[name]=m
    return result

def transform(Z,cal):
    return {key:sigmoid(Z@coeff[:-1]+coeff[-1]) for key,coeff in cal.items()}

def estimate(network,x,t):
    return np.column_stack([raw(network['base'],x),deepnet.logits(network,x,t)])

def check_split(data,tr,te,strict):
    assert not np.intersect1d(data.g[tr],data.g[te]).size
    if strict:assert not np.intersect1d(data.q[tr],data.q[te]).size
    assert not np.any(tr&te) and tr.any() and te.any()

class Experiment:
    def __init__(self,data,mode):
        self.data=data;self.mode=mode
        self.v,self.s,self.a=BRANCH[mode]
        X,T,keys,self.use=data.matrix(mode,'differences')
        self.keys=keys
        self.learn=np.isfinite(X).any(axis=1)
        ref=data.reference[mode]
        assert ref['keys']==keys and ref['metrics']['n']==self.use.sum()
        self.y=data.y.copy()
        self.w=np.zeros(len(self.y))
        self.w[self.learn]=sample_weights(data.side[self.learn],data.fold[self.learn])
        self.prefix=CDIR/('nn-'+mode)
        self.cache={};self.counter=0
        self.names=['linear','dense','deep','mixed']+(['temporal'] if self.v else [])
        self.logs={}
        self.clock=time.monotonic()
    def one(self,excluded,question,family):
        # Total weights are equal in each (fold, presentation order) group.
        # Holding folds excludes whole groups. Recompute weights when a
        # question is withheld because this also removes rows inside groups.
        if not self.a:family='differences'
        key=tuple(sorted(excluded)),question,family
        if key in self.cache:return self.cache[key]
        d=self.data;x,t,_,ok=d.matrix(self.mode,family)
        subset=self.learn & (True if question=='all' else d.q!=question)
        train=subset & ~np.isin(d.fold,excluded)
        wt=sample_weights(d.side[train],d.fold[train])
        m=deepnet.fit_bank(x[train],t[train],self.y[train],wt,self.v,d.g[train],d.q[train])
        m['base']=fit(x[train],self.y[train],PENALTY,wt)
        assert np.allclose(m['mean'],m['base']['mean']) and np.allclose(m['sd'],m['base']['sd'])
        self.counter+=1
        out=estimate(m,x,t)
        # Only retain arrays of predictions for common inner fits. Discard
        # all temporary weights other than those needed for alternate windows.
        self.cache[key]=out,m if (len(excluded)<=1 and question=='all') else None
        return self.cache[key]
    def fold_test(self,i,question,family,views=()):
        d=self.data
        x,t,_,eligible=d.matrix(self.mode,family)
        assert np.array_equal(self.use,eligible)
        strict=question!='all'
        tr=self.learn.copy();te=self.use.copy()
        if i is not None:
            tr &= d.fold!=i;te &= d.fold==i
        if strict:
            tr &= d.q!=question;te &= d.q==question
        if i is not None:check_split(d,tr,te,strict)
        sub=[] if i is None else [i]
        outer,net=self.one(sub,question,family)
        inner=np.full_like(outer,np.nan)
        for j in np.unique(d.fold[tr]):
            aa=tr&(d.fold!=j);bb=tr&(d.fold==j)
            check_split(d,aa,bb,False)
            inner[bb]=self.one(sub+[int(j)],question,family)[0][bb]
        use=tr&eligible
        w=sample_weights(d.side[tr],d.fold[tr])
        u=w[eligible[tr]]
        assert np.isfinite(inner[use]).all() and len(u)==use.sum()
        cal=calibration(inner[use],self.y[use],u)
        if i is None:return net,cal
        pred=transform(outer[te],cal)
        pred['prior']=np.full(te.sum(),np.average(self.y[use],weights=u))
        self.record('people' if not strict else self.scope,te,pred)
        for part in views:
            xx,tt,kk,valid=d.matrix(self.mode,family,part)
            assert kk==self.keys
            mask=valid&(d.fold==i)
            self.record(part,mask,transform(estimate(net,xx[mask],tt[mask]),cal))
    def record(self,scope,te,pred):
        for k,p in pred.items():
            dst=self.logs.setdefault(scope+'_'+k,np.full(len(self.y),np.nan))
            assert np.isnan(dst[te]).all() and np.isfinite(p).all()
            dst[te]=p
    def stats(self,scope):
        d=self.data;out={}
        base=self.logs.get(scope+'_prior')
        for k in self.names:
            p=self.logs[scope+'_'+k];mask=np.isfinite(p)
            if scope in ('people','questions','fixed'):assert np.array_equal(mask,self.use)
            m=metrics(self.y[mask],p[mask],base[mask] if base is not None else None)
            if scope in ('people','questions','fixed'):
                m['byQuestion']={j:describe(metrics(self.y[ix],p[ix],base[ix])) for j in np.unique(d.q)
                                  if (ix:=mask & (d.q==j)).any()}
                m['folds']=[describe(metrics(self.y[ix],p[ix],base[ix])) for i in range(5)
                            if (ix:=mask & (d.fold==i)).any()]
            out[k]=m
        return out
    def confirm(self,stats):
        ref=self.data.reference[self.mode]
        for scope,key in [('people',ref['metrics']),('fixed',ref['newQuestions']),
                          ('questions',ref.get('nested',ref)['newQuestions'])]:
            for name in ['accuracy','brier','auc','falsePositive','miss','baseBrier']:
                value=stats[scope]['linear'][name]
                assert abs(value-key[name])<2.e-8,(self.mode,scope,name,value,key[name])
    def go(self):
        d=self.data
        views=['first','early','last'] if self.v else []
        for i in range(5):
            self.fold_test(i,'all','differences',views)
        full,cal=self.fold_test(None,'all','differences')
        old=d.reference[self.mode]
        assert np.allclose(full['base']['weights']*cal['linear'][0],old['weights'],atol=1.e-8)
        assert abs(full['base']['bias']*cal['linear'][0]+cal['linear'][-1]-old['bias'])<1.e-8
        print(self.mode,'5-fold calibration done',self.counter,'banks',round(time.monotonic()-self.clock,1),'s',flush=True)
        self.cache.clear()
        for q in np.unique(d.q):
            for i in range(5):
                family=d.selection['selectedInsideFolds']['newQuestions'][f'{i}-{q}']
                self.scope='questions';self.fold_test(i,q,family)
                self.scope='fixed';self.fold_test(i,q,'differences')
            print(self.mode,'held out question',q,'banks',self.counter,round(time.monotonic()-self.clock,1),'s',flush=True)
            self.cache.clear()
        stats={k:self.stats(k) for k in ['people','questions','fixed']+views}
        self.confirm(stats)
        # Randomly flip each pair as a unit. This preserves overall balance.
        self.y=(d.y+np.random.default_rng(113).integers(0,2,size=(int(d.g.max())+1,5))[d.g,d.q.astype(int)])%2
        original=self.logs;self.logs={}
        for i in range(5):self.fold_test(i,'all','differences')
        stats['permuted']={k:describe(m) for k,m in self.stats('people').items()}
        self.y=d.y;self.logs=original
        payload=dict(stamp=d.source,mode=self.mode,keys=self.keys,bank=full,cal=cal,stats=stats,
                     banks=self.counter,trained=int(self.learn.sum()),seeds=deepnet.SEEDS,steps=deepnet.STEPS)
        np.savez_compressed(self.prefix.with_suffix('.npz'),**self.logs)
        # Full precision in the work cache. Reduce precision only for distribution.
        temp=self.prefix.with_suffix('.tmp')
        temp.write_text(json.dumps(payload,default=lambda v:v.tolist(),allow_nan=False,separators=(',',':')),encoding='utf8')
        temp.replace(self.prefix.with_suffix('.json'))
        print('COMPLETE',self.mode,'reference matched',self.counter,'banks',round(time.monotonic()-self.clock,1),'s')
        for k in self.names:
            print(k,*[(s,round(stats[s][k]['accuracy'],4),round(stats[s][k]['brier'],5),round(stats[s][k]['auc'],4))
                        for s in ['people','questions','fixed']],flush=True)
def run():
    deepnet.gradient_test()
    d=Data()
    print('Experiment ID',d.source,flush=True)
    for mode in [a for a in sys.argv[1:] if not a.startswith('--')] or MODES:
        assert mode in MODES
        cache=CDIR/('nn-'+mode+'.json')
        if '--resume' in sys.argv and cache.exists() and cache.with_suffix('.npz').exists() and read(cache)['stamp']==d.source:
            print('Using matching results',mode,flush=True);continue
        Experiment(d,mode).go()
if __name__=='__main__':run()

