"""Model definitions for Guanwei. No face identity, transcripts, durations,
names, question IDs or participant attributes enter the classifiers."""
import numpy as np
import datasets as ds
from learn import cross,group_folds,metrics,plain,dump
from pathlib import Path
import json
ROOT=Path(__file__).resolve().parent
def hri_data():
    cols,x=ds.hri()
    # Cross-check coding against Alzahrani et al., Table 1(a), DOI 10.1145/3776574.3831129.
    # The column is called truth but the paper's deception-minus-truth contrasts
    # match code 1 minus code 0 (all five to reporting precision).
    assert len(x)==1444 and cols[0]=='truth'
    signs={'avg_face_expression_sad':.052,'avg_face_expression_neutral':-.035,'browOuterUpLeft':-.041,'browOuterUpRight':-.026,'avg_face_expression_surprise':-.002}
    for k,v in signs.items():
        j=cols.index(k)
        diff=np.nanmean(x[x[:,0]==1,j])-np.nanmean(x[x[:,0]==0,j])
        assert abs(diff-v)<.00055,(k,diff)
    ok=np.isfinite(x).all(axis=1)&(np.max(x[:,8:60],axis=1)>.001)
    orig=np.where(ok)[0]
    x=x[ok]
    # Enforce one vote per duplicated vector or shared audio/visual record.
    # Discard conflicted components entirely, retain one row of each remaining.
    parent=np.arange(len(x))
    def root(i):
        while parent[i]!=i:
            parent[i]=parent[parent[i]];i=parent[i]
        return i
    for block in [x[:,8:60],x[:,60:]]:
        first={}
        for i,row in enumerate(block):
            key=tuple(row)
            if key in first:parent[root(i)]=root(first[key])
            else:first[key]=i
    bins={}
    for i in range(len(x)):bins.setdefault(root(i),[]).append(i)
    groups=[r for r in bins.values() if len(set(x[r,0]))==1]
    use=[r[0] for r in groups]
    x=x[use]
    y=x[:,0].copy()
    face={k:x[:,i] for i,k in enumerate(cols) if 9<=i<60}
    audio={k:x[:,i] for i,k in enumerate(cols) if k in ['F0_Mean_Hz','F0_Std_Hz','Voiced_Ratio']}
    audio['f0cv']=audio['F0_Std_Hz']/np.maximum(audio['F0_Mean_Hz'],65)
    audio['rmscv']=x[:,cols.index('RMS_Std')]/np.maximum(x[:,cols.index('RMS_Mean')],.00001)
    # Data release does not identify participants. Contiguous row-block
    # validation after duplicate handling, never represented as subject disjoint.
    fold=np.minimum(4,np.array(orig)[use]*5//1444)
    return face,audio,y,fold,dict(original=1444,valid=int(ok.sum()),distinct=len(bins),conflicts=len(bins)-len(use),n=len(use))
def train_hri():
    face,audio,y,fold,info=hri_data()
    print('HRI',info,'positives',int(y.sum()))
    models={}
    for name,features in [('hriFace',face),('hriAV',{**face,**audio})]:
        keys=list(features);X=np.column_stack(list(features.values()))
        m,p=cross(X,y,np.arange(len(X)),fold,keys,.12,verbose=True)
        m.pop('groups')
        for row in m['folds']:row.pop('groups')
        m['validation']='contiguous-blocks';m['source']='HRI';m['counts']=info
        models[name]=m
        print(name,[round(v['auc'],3) for v in m['folds']])
    return models
def id_audio():
    k,x,y,g,side,q=ds.indonesia()
    # In the official 1.0.0 notebook vectors are concatenated in groups of
    # 13: mean, std, delta mean, delta std, delta^2 mean, delta^2 std.
    # The printed headers alternate mean/std instead. Use validated indices.
    mfcc=x[:,2:80].reshape(-1,6,13)
    assert np.min(mfcc[:,1::2,:])>=0
    voice={}
    for j in [1,3,5]:
        for i in range(13):
            voice['c'+str(i)+'s'+str(j)]=np.log1p(mfcc[:,j,i])
    for part in ['spectral_centroid','spectral_bandwidth','spectral_rolloff','zcr']:
        mean,std=[x[:,k.index(part+'_'+s)] for s in ['mean','std']]
        voice[part+'Rel']=std/np.maximum(.00001,mean)
    for part in ['pause_ratio','pause_frequency','avg_pause_duration','longest_pause_duration','pause_variability']:
        voice[part]=x[:,k.index('pause_'+part)]
    assert np.isfinite(np.column_stack(list(voice.values()))).all()
    return voice,y,g,side,q
def id_train(X,keys,y,g,side,q,bootstrap=0,penalty=.12):
    # Order of true/false presentation differs between sides. Give both
    # orders equal weight per training fold, never supply side as a feature.
    f=group_folds(g,side)
    w=np.ones(len(y))
    for c in np.unique(side):
        for fold in np.unique(f):
            z=(side==c)&(f==fold)
            w[z]=1/max(1,z.sum())
    m,p=cross(X,y,g,f,keys,penalty,w,verbose=True,bootstrap=bootstrap)
    m['byOrder']={c:metrics(y[side==c],p[side==c]) for c in np.unique(side)}
    m['byQuestion']={c:metrics(y[q==c],p[q==c]) for c in np.unique(q)}
    m['source']='ID';m['validation']='subject-5fold'
    print('AUC by order', {c:round(r['auc'],3) for c,r in m['byOrder'].items()})
    return m,p
def train_acoustic():
    voice,y,g,side,q=id_audio()
    m,p=id_train(np.column_stack(list(voice.values())),list(voice),y,g,side,q,500)
    return {'idAudio':m}
if __name__=='__main__':
    models={**train_hri(),**train_acoustic()}
    dump(models,ROOT/'initial.json')

