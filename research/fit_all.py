"""Fit public, subject-disjoint, single-speaker experimental label classifiers.

Run after extract.py. The only deployable output is models.json, an aggregate
with no sample rows. --pilot and --audio never overwrite a complete build.
"""
from pathlib import Path
import json,sys,argparse,hashlib
import numpy as np
from training import id_audio, train_hri
from learn import fit,cross,raw,metrics,auc,sigmoid,group_folds,dump,plain
from datasets import ROOT,indonesia
from points import CDIR,EXPECTED,N
PENALTY=.12
REPS=1000
MODES=['idFull','idFusion','idFaceSpeech','idMotion','idVisual','idFace','idArms','idShoulders','idAudio']
AUDIO={'idFull','idFusion','idFaceSpeech','idAudio'}
ARMS={'idFull','idMotion','idArms'}
POSE={'idArms','idShoulders'}
BODY={'idFusion','idVisual'}|ARMS|POSE

def describe(m):
    # Omit bulky histograms from stratified diagnostics only.
    return {k:v for k,v in m.items() if k!='bins'}
def sample_weights(side,fold):
    # Equal total weight for the two counterbalanced orders within each fold.
    w=np.ones(len(fold))
    for c in np.unique(side):
        for f in np.unique(fold):
            mask=(side==c)&(fold==f)
            w[mask]=1/max(1,mask.sum())
    return w

def double_holdout(X,y,g,fold,side,q,keys,include):
    # Test samples share neither question index nor participant with training.
    pred=np.full(len(y),np.nan);base=pred.copy()
    for i in np.unique(fold):
        for j in np.unique(q):
            te=(fold==i)&(q==j)&include
            if not te.any():continue
            tr=(fold!=i)&(q!=j)
            if len(set(y[tr&include]))<2:continue
            assert not set(g[te]).intersection(g[tr]) and not set(q[te]).intersection(q[tr])
            w=sample_weights(side[tr],fold[tr])
            m,_=cross(X[tr],y[tr],g[tr],fold[tr],keys,PENALTY,w,eligible=include[tr])
            pred[te]=sigmoid(raw(m,X[te]))
            base[te]=np.average(y[tr&include],weights=w[include[tr]])
    assert np.isfinite(pred[include]).all()
    report=metrics(y[include],pred[include],base[include])
    report['byQuestion']={j:describe(metrics(y[k],pred[k],base[k])) for j in np.unique(q) if (k:=include & (q==j)).any()}
    return report

def nested_family(mode,landmarks,scheme):
    # Redo the outer evaluation with feature choices made inside each training
    # partition. The same audio feature selection rule is shared by AV models.
    global voice
    from selection import candidates
    y,g,side,q=labels
    saved=voice
    rawVoice,*_=id_audio()
    bank=candidates(list(rawVoice))
    observed={}
    try:
        for kind,picks in scheme.items():
            pred=np.full(len(y),np.nan)
            base=np.full(len(y),np.nan)
            for key,group in picks.items():
                i,question=key.split('-')
                i=int(i)
                voice={k:rawVoice[k] for k in bank[group]}
                X,keys,eligible=matrix(landmarks,mode)
                te=(splits==i) & eligible
                tr=splits!=i
                if question!='all':
                    te &= q==question
                    tr &= q!=question
                    assert not set(q[te]).intersection(q[tr])
                assert not set(g[te]).intersection(g[tr])
                if not te.any():continue
                w=sample_weights(side[tr],splits[tr])
                m,_=cross(X[tr],y[tr],g[tr],splits[tr],keys,PENALTY,w,eligible=eligible[tr])
                pred[te]=sigmoid(raw(m,X[te]))
                base[te]=np.average(y[tr&eligible],weights=w[eligible[tr]])
            assert np.isfinite(pred[eligible]).all()
            summary=describe(metrics(y[eligible],pred[eligible],base[eligible]))
            summary['byQuestion']={j:describe(metrics(y[k],pred[k],base[k])) for j in np.unique(q) if (k:=eligible & (q==j)).any()}
            observed[kind]=summary
    finally:
        voice=saved
    return observed

def matrix(landmarks,mode,part='center'):
    y,g,side,q=labels
    audio=np.column_stack(list(voice.values()))
    vk=list(voice)
    if mode=='idAudio':
        return audio,vk,np.ones(len(y),bool)
    start=landmarks['nFace'] if mode in POSE else 0
    visual=landmarks['keys'][start:None if mode in ARMS else landmarks['nBody'] if mode in BODY else landmarks['nFace']]
    assert not set(vk).intersection(visual)
    img=np.full((len(y),len(visual)),np.nan,dtype=float)
    for i,clip in landmarks['windows'].items():
        r=clip.get(part)
        if r:
            img[int(i)]=[r['vector'].get(k,np.nan) for k in visual]
    eligible=np.isfinite(img).all(axis=1)
    if mode in AUDIO:
        return np.column_stack([img,audio]),visual+vk,eligible
    return img,visual,eligible

def check_input_order(data):
    # The browser will evaluate this exact input and compare it to Python.
    # Construct a synthetic z pattern. Never distribute individual data.
    z=(np.arange(len(data['mean']))%17-8)*.41
    data['checkProbability']=float(sigmoid(raw(data,data['mean']+data['sd']*z)))

def bootstrap_diff(g,y,first,second,reps=REPS):
    sample=np.random.default_rng(2026)
    blocks=[np.flatnonzero(g==j) for j in np.unique(g)]
    delta=(y-first)**2-(y-second)**2
    out=[]
    for _ in range(reps):
        idx=np.concatenate([blocks[i] for i in sample.integers(len(blocks),size=len(blocks))])
        out.append(delta[idx].mean())
    return {'brierDelta':delta.mean(),'ci95':np.quantile(out,[.025,.975])}

def alternate_views(X,keys,mode,fold,use,y,g,side,landmarks):
    # Each held-out speaker's first/last/early window is scored with a model
    # trained and calibrated only on other speakers' central windows.
    result={}; fitted={}
    for i in np.unique(fold):
        tr=fold!=i
        fitted[i],_=cross(X[tr],y[tr],g[tr],fold[tr],keys,PENALTY,sample_weights(side[tr],fold[tr]),eligible=use[tr])
    for part in ['first','last','early']:
        xx,kk,ok=matrix(landmarks,mode,part)
        assert kk==keys
        pp=np.zeros(len(splits))
        for i,model in fitted.items():
            te=splits==i
            assert not set(g[fold!=i]).intersection(labels[1][te])
            pp[te]=sigmoid(raw(model,xx[te]))
        ix=ok & sourceMask
        if ix.any():result[part]=describe(metrics(labels[0][ix],pp[ix]))
    return result

def fit_path(mode,landmarks,pilot=False,extra=True):
    y,g,side,q=labels
    X,keys,include=matrix(landmarks,mode)
    include &= sourceMask
    # Incomplete channels receive a zero standardized contribution. Other
    # valid channels still constrain the shared coefficients. Only fully
    # observed eligible rows enter calibration and held-out metrics.
    learn=sourceMask & np.isfinite(X).any(axis=1)
    use=include[learn]
    if include.sum()<35 or len(set(y[include]))<2 or any(len(set(y[include & (splits!=k)]))<2 for k in range(5)):
        print(mode,'not enough usable labelled observations',int(include.sum()));return None
    print('\nFitting',mode,'eligible',int(include.sum()),'training',int(learn.sum()),flush=True)
    xx=X[learn];yy=y[learn];gg=g[learn];ff=splits[learn];ss=side[learn];qq=q[learn]
    assert len(np.unique(ff))==5
    w=sample_weights(ss,ff)
    m,p=cross(xx,yy,gg,ff,keys,PENALTY,w,verbose=True,bootstrap=100 if pilot else REPS,eligible=use)
    check_input_order(m)
    m['source']='ID';m['validation']='subject-5fold'
    m['byOrder']={c:describe(metrics(yy[z],p[z])) for c in np.unique(ss[use]) if (z:=use & (ss==c)).any()}
    m['byQuestion']={c:describe(metrics(yy[z],p[z])) for c in np.unique(qq[use]) if (z:=use & (qq==c)).any()}
    m['byLength']={}
    for a,b in [(0,3.5),(3.5,8),(8,20),(20,1.e5)]:
        z=use & (durations[learn]>=a) & (durations[learn]<b)
        if z.any():m['byLength'][str(a)]=describe(metrics(yy[z],p[z]))
    if not pilot:
        m['newQuestions']=double_holdout(xx,yy,gg,ff,ss,qq,keys,use)
        print('new subjects + new questions',{k:round(m['newQuestions'][k],4) for k in ['auc','accuracy','brier']})
        if mode in AUDIO:
            m['selectedFamily']=selection['chosen']
            m['nested']=nested_family(mode,landmarks,selection['selectedInsideFolds'])
            assert np.isclose(m['nested']['participantOnly']['brier'],m['metrics']['brier'],atol=1.e-7)
            print('nested selection', {k:round(m['nested']['newQuestions'][k],4) for k in ['auc','accuracy','brier']})
    out={'model':m,'extras':{}}
    if extra and not pilot:
        if mode!='idAudio':
            out['extras']['visualWindowShift']=alternate_views(xx,keys,mode,ff,use,yy,gg,ss,landmarks)
        # Deterministic paired permutation sanity check, preserving proportion.
        # Same permutation across modalities, independent bit per speaker/question.
        flips=np.random.default_rng(113).integers(0,2,size=(int(g.max())+1,5))
        yp=(yy+flips[gg,qq.astype(int)])%2
        mp,_=cross(xx,yp,gg,ff,keys,PENALTY,w,eligible=use)
        out['extras']['shuffledPairs']=describe(mp['metrics'])
        # Fit using only complete cases to check dependence on training mask.
        if mode in AUDIO and mode!='idAudio' and not np.all(use):
            mc,_=cross(xx[use],yy[use],gg[use],ff[use],keys,PENALTY,sample_weights(ss[use],ff[use]))
            out['extras']['completeCasesOnly']=describe(mc['metrics'])
    final=np.full(len(y),np.nan)
    final[learn]=p
    final[~include]=np.nan
    return out,final

def complete_windows(landmarks,g):
    ids=set(map(int,landmarks['windows']))
    done={i for i in np.unique(g) if set(np.flatnonzero(g==i)).issubset(ids)}
    return {**landmarks,'completeSubjects':len(done),'windows':{
        k:v for k,v in landmarks['windows'].items() if g[int(k)] in done}}

def run(pilot=False,audio=False,no_extra=False,preview=False):
    global voice,labels,splits,durations,sourceMask,selection
    from selection import candidates
    rawVoice,y,g,side,q=id_audio()
    selection=json.loads((ROOT/'selection.json').read_text())
    assert selection['penalty']==PENALTY
    voice={k:rawVoice[k] for k in candidates(list(rawVoice))[selection['chosen']]}
    labels=y,g,side,q
    # Assign every speaker to a fixed outer fold once, before eligibility.
    splits=group_folds(g,side)
    k,data,*_=indonesia()
    durations=data[:,k.index('audio_duration')]
    landmarks=None
    sourceMask=np.ones(len(y),bool)
    assert int(audio)+int(pilot)+int(preview)<=1
    if not audio:
        landmarks=json.loads((CDIR/('partial.json' if pilot or preview else 'windows.json')).read_text())
        assert len(landmarks['keys'])==53 and landmarks['nFace']==27 and landmarks['nBody']==37
        if pilot:
            # Complete participants only. The source CSV is blocked by label.
            sourceMask[:]=False
            ids=set(map(int,landmarks['windows']))
            for i in np.unique(g):
                if set(np.flatnonzero(g==i)).issubset(ids):sourceMask[g==i]=True
            print('pilot: complete labels',int(sourceMask.sum()),'participants',int(sourceMask.sum())//8)
            if sourceMask.sum()<80:return
        elif preview:
            # The complete audio dataset has its own checksums. Suppress all
            # image rows of a person until all eight clips are available.
            landmarks=complete_windows(landmarks,g)
            assert landmarks['completeSubjects']>=100
            print('development build: complete visual participants',landmarks['completeSubjects'])
        else:
            valid=json.loads((CDIR/'landmark_source.json').read_text())
            assert valid['md5']==EXPECTED and landmarks['blocks']==N and len(landmarks['windows'])==len(g)
    models={};scores={};details={}
    for mode in (['idAudio'] if audio else MODES):
        result=fit_path(mode,landmarks,pilot,not no_extra)
        if not result:continue
        out,scores[mode]=result
        models[mode]=out['model']
        details[mode]=out['extras']
    pairs={}
    for key,comp in [('idFull','idAudio'),('idFull','idFusion'),('idMotion','idVisual'),('idFull','idMotion'),('idFusion','idAudio'),('idFaceSpeech','idAudio'),('idFusion','idVisual'),('idVisual','idFace'),('idFusion','idFaceSpeech')]:
        if key not in scores or comp not in scores:continue
        x=scores[key];z=scores[comp];ok=np.isfinite(x)&np.isfinite(z)
        pair={'mode':key,'comparison':comp,'primary':describe(metrics(y[ok],x[ok])),'other':describe(metrics(y[ok],z[ok]))}
        pair.update(bootstrap_diff(g[ok],y[ok],x[ok],z[ok],reps=100 if pilot else REPS))
        pairs[key+'-'+comp]=pair
        if comp=='idAudio':models[key]['matchedAudio']={**pair['other'],'brierDelta':pair['brierDelta'],'ci95':pair['ci95']}
        print('same clips',key,comp,pair['primary']['n'],round(pair['primary']['auc'],3),round(pair['other']['auc'],3))
    if not pilot and not audio and not no_extra:
        hri=train_hri()
        details['comparisonDataset']={key:{f:m[f] for f in ('counts','metrics','folds','calibration','validation')} for key,m in hri.items()}
    report={'features':'changing geometry and spectral statistics only','regularization':PENALTY,'pilot':pilot,'selection':selection,
            'subjects':int(sourceMask.sum())//8,'foldSizes':[len(np.unique(g[(splits==i)&sourceMask])) for i in range(5)],
            'byModel':{k:{f:m[f] for f in m if f not in ['mean','sd','weights','bias','keys']} for k,m in models.items()},
            'diagnostics':details,'paired':pairs}
    if preview:
        for m in models.values():m['previewSubjects']=landmarks['completeSubjects']
        report['previewSubjects']=landmarks['completeSubjects']
    if not pilot and not audio and not preview:
        report['landmarks']={k:valid[k] for k in ('bytes','md5','frames')}
    # A constant classifier offers no usable signal. Retain its failed
    # evaluation in the report. Do not present a static percentage as a reading.
    valid_models={k:m for k,m in models.items() if m['calibration'][0]>0 and m['metrics']['brier']<m['metrics']['baseBrier'] and m['metrics']['auc']>.50}
    report['included']=list(valid_models)
    print('candidates which improve on constant baseline',report['included'])
    out='pilot-' if pilot else 'sound-' if audio else 'preview-' if preview else ''
    dump(valid_models,ROOT/(out+'models.json'))
    dump(report,ROOT/(out+'validation.json'))
    if not pilot:assert 'idAudio' in valid_models

if __name__=='__main__':
    cli=argparse.ArgumentParser()
    cli.add_argument('--pilot',action='store_true')
    cli.add_argument('--audio',action='store_true')
    cli.add_argument('--preview',action='store_true')
    cli.add_argument('--no-extra',action='store_true')
    args=cli.parse_args()
    run(args.pilot,args.audio,args.no_extra,args.preview)

