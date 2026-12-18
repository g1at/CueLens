"""Compare fold predictions on exactly matched samples and package weights.
The user-facing files contain aggregate parameters and diagnostics only.
"""
import json,copy
import numpy as np
from deepfit import MODES,BRANCH,Data,CDIR,ROOT,read,estimate,transform
from learn import sigmoid,dump,plain,metrics,auc
from fit_all import describe

B=2000
def arraydict(d):
    return {k:np.array(v) for k,v in d.items()}
def unpack(d):
    n=d['bank']
    return dict(base=arraydict(n['base']),mean=np.array(n['mean']),sd=np.array(n['sd']),
                tscale=np.array(n['tscale']),bank={k:[arraydict(p) for p in nets] for k,nets in n['bank'].items()})
def ordered(stats,key):
    return (stats['people'][key]['accuracy']+stats['questions'][key]['accuracy'],
            -stats['people'][key]['brier']-stats['questions'][key]['brier'])
def pick(stats,cal):
    s,t=stats['people'],stats['questions']
    def ok(k):
        return s[k]['accuracy']>s['linear']['accuracy'] and t[k]['accuracy']>=t['linear']['accuracy'] and all(
            a[k]['brier']<=a['linear']['brier'] for a in (s,t))
    new=[k for k in ('dense','temporal','deep','mixed') if k in s and max(cal[k][1:-1])>0]
    allowed=[k for k in new if ok(k)]
    choice=max(allowed,key=lambda k:ordered(stats,k)) if allowed else 'linear'
    best=choice if allowed else max(new,key=lambda k:ordered(stats,k)) if new else 'linear'
    return choice,best,allowed

def bootstrap(y,g,p,old,base):
    # Draw participant blocks. All clips from a sampled person stay together.
    _,idx=np.unique(g,return_inverse=True);n=int(idx.max()+1)
    weights=np.random.default_rng(2026).multinomial(n,np.full(n,1/n),size=B)
    def agg(x):return np.bincount(idx,weights=np.asarray(x,float),minlength=n)
    correct=((p>=.5)==y).astype(float)
    ref=((old>=.5)==y).astype(float)
    delta=np.column_stack([agg(correct),agg((p-y)**2-(base-y)**2),
                           agg(correct-ref),agg((p-y)**2-(old-y)**2),agg(np.ones(len(g)))])
    out=weights@delta
    ranges=np.quantile(out[:,:-1]/out[:,-1:],[.025,.975],axis=0)
    # AUC intervals use the same within-person clustering as other metrics.
    blocks=[np.flatnonzero(idx==j) for j in range(n)]
    boot=[]
    for w in weights[:1000]:
        ii=np.concatenate([blocks[j] for j in np.repeat(np.arange(n),w)])
        boot.append(auc(y[ii],p[ii]))
    return dict(accDelta=float((correct-ref).mean()),acc95=ranges[:,2],
                brierDelta=float(((p-y)**2-(old-y)**2).mean()),brier95=ranges[:,3],
                gains=int(((correct==1)&(ref==0)).sum()),losses=int(((correct==0)&(ref==1)).sum()),
                group95=np.column_stack([np.quantile(boot,[.025,.975]),ranges[:,:2]]))

def sample(model):
    v=len(model['nn']['tscale'])
    seq=np.sin((np.arange(12*v).reshape(12,v)+1)*.37)*.3
    x=np.array(model['mean'])+np.array(model['sd'])*(np.arange(len(model['keys']))%17-8)*.41
    return x,seq

def short(m):
    return {k:v for k,v in m.items() if k not in ('folds','bins','byQuestion')}
def main():
    d=Data();raw={};pred={};modes={}
    repeats=read('recheck.json')
    assert repeats['stamp']==d.source and len(repeats['results'])==3
    for mode in MODES:
        r=read(CDIR/('nn-'+mode+'.json'))
        assert r['stamp']==d.source and r['mode']==mode
        raw[mode]=r
        with np.load(CDIR/('nn-'+mode+'.npz')) as f:
            pred[mode]={k:f[k] for k in f.files}
        selected,alt,passed=pick(r['stats'],r['cal'])
        # Added after a stability check found the initial visual-only gain
        # reversed in every repeat. This veto is disclosed in the report.
        if selected!='linear':
            reruns=[z[mode]['people'] for z in repeats['results'].values()]
            if all(m[selected]['accuracy']<m['linear']['accuracy'] for m in reruns):selected='linear'
        modes[mode]=selected,alt,passed
    deploy={};benchmark={}
    for mode in MODES:
        r=raw[mode];results=r['stats'];model=copy.deepcopy(d.reference[mode])
        chosen,alt,accepted=modes[mode]
        assert r['keys']==model['keys']
        net=unpack(r);cal=arraydict(r['cal'])
        co=cal[alt]
        v,s,a=BRANCH[mode]
        # Calibrated logistic coefficients already present in the old file.
        # Convert their logit back only for late-fusion models.
        linear=co[0]/model['calibration'][0]
        nn={'tscale':net['tscale'],'v':v,'linear':linear,'bias':co[-1]-linear*model['calibration'][1],
            'parts':[{ 'type':k,'scale':co[i+1],'nets':nets} for i,(k,nets) in enumerate(net['bank'].items()) if co[i+1]>0]}
        active=results['people'][chosen]
        model.update(nn=nn,engine=chosen,challenger=alt,validation='person-5fold-neural-comparison',
                     metrics={k:v for k,v in active.items() if k not in ('byQuestion','folds')},
                     byQuestion=active['byQuestion'],folds=active['folds'],newQuestions=results['fixed'][chosen],
                     nested={'newQuestions':results['questions'][chosen],'participantOnly':short(active)})
        for k in ('byOrder','byLength','matchedAudio','previewSubjects'):model.pop(k,None)
        x,seq=sample(model)
        check=transform(estimate(net,x[None,:],seq[None,:,:]),cal)
        model['checkProbability']=float(check[chosen][0])
        model['checkOther']=float(check[alt][0])
        x,seq,keys,ok=d.matrix(mode,'differences')
        pp=pred[mode];p=pp['people_'+chosen]
        assert np.array_equal(ok,np.isfinite(p))
        intervals={}
        for scope in ['people','questions','fixed']:
            conf={}
            for k in dict.fromkeys([alt,chosen,'linear']):
                conf[k]=bootstrap(d.y[ok],d.g[ok],pp[scope+'_'+k][ok],pp[scope+'_linear'][ok],pp[scope+'_prior'][ok])
            intervals[scope]=conf
        model['groupBootstrap95']=intervals['people'][chosen]['group95']
        if a and v:
            other=pred['idAudio']['people_'+modes['idAudio'][0]][ok]
            ci=bootstrap(d.y[ok],d.g[ok],p[ok],other,pp['people_prior'][ok])
            model['matchedAudio']=dict(**describe(metrics(d.y[ok],other)),brierDelta=ci['brierDelta'],ci95=ci['brier95'])
        brief={sc:{k:short(m) for k,m in dd.items()} for sc,dd in results.items()}
        model['benchmark']={sc:brief[sc] for sc in ['people','questions','fixed']}
        model['diff95']={sc:intervals[sc][alt]['acc95'] for sc in ['people','questions']}
        # Independently compare correctly matched candidates first. No clips,
        # identifiers, source time series or raw media enter the model file.
        params=sum(sum(v.size for v in p.values()) for b in nn['parts'] for p in b['nets'])
        item=dict(selected=chosen,initial=pick(results,r['cal'])[0],challenger=alt,passed=accepted,summary=brief,
                  features=len(keys),people=model['groups'],examples=int(ok.sum()),training=r['trained'],
                  weights=params,paired=intervals,banks=r['banks'],calibration=cal,
                  byQuestion={sc:{k:rs['byQuestion'] for k,rs in results[sc].items()} for sc in ['people','questions']},
                  byFold={sc:{k:rs['folds'] for k,rs in results[sc].items()} for sc in ['people','questions']})
        deploy[mode]=model;benchmark[mode]=item
        print(mode,chosen,'alternative',alt,'allowed',accepted,'DNN parameters',params,
              'gains/losses',intervals['people'][alt]['gains'],intervals['people'][alt]['losses'],
              'paired',np.round(intervals['people'][alt]['acc95'],4),flush=True)
    dump(deploy,ROOT/'deployed.json')
    dump(dict(version=4,stamp=d.source,participants=196,clips=1568,foldSizes=[40,39,39,39,39],bootstrap=B,
              seeds=r['seeds'],steps=r['steps'],modes=benchmark),ROOT/'benchmark.json')
if __name__=='__main__':main()
