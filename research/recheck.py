"""Sensitivity to speaker splits after deployment choices are frozen.
Use the fixed feature set for both methods. Do not tune on these repeats."""
from deepfit import Data,Experiment,read,dump,ROOT,CDIR,MODES,describe
from deepexport import pick
import numpy as np
def run():
    data=Data();changed={}
    for k in MODES:
        r=read(CDIR/('nn-'+k+'.json'))
        assert data.source==r['stamp']
        choice=pick(r['stats'],r['cal'])[0]
        if choice!='linear':changed[k]=choice
    result={}
    for seed in (907,1102,3519):
        rng=np.random.default_rng(seed)
        groups,first=np.unique(data.g,return_index=True)
        fold=np.zeros(len(data.g),int);offset=0
        for k in np.unique(data.side):
            order=rng.permutation(groups[data.side[first]==k])
            for j,g in enumerate(order):fold[data.g==g]=(j+offset)%5
            offset=(offset+len(order)+1)%5
        assert np.array_equal(np.bincount(fold)//8,[40,39,39,39,39])
        assert all(len(np.unique(fold[data.g==g]))==1 for g in groups)
        data.fold=fold;byMode={}
        for mode,chosen in changed.items():
            task=Experiment(data,mode)
            for q in ['all','1','2','3','4']:
                task.scope='fixed'
                for i in range(5):task.fold_test(i,q,'differences')
                task.cache.clear()
            score={}
            for test in ['people','fixed']:
                both=task.stats(test)
                score[test]={k:describe(both[k]) for k in ['linear',chosen]}
                print(seed,mode,test,[(k,round(v['accuracy'],4),round(v['brier'],5)) for k,v in score[test].items()],flush=True)
            byMode[mode]=score
        result[str(seed)]=byMode
    dump(dict(stamp=data.source,scope='frozen deployed features, new participant assignment',results=result),ROOT/'recheck.json')
if __name__=='__main__':run()
