"""Compare seven prespecified audio feature families with the same penalty.

For each outer test block, perform feature-family choice *again* on the
training fold alone. Minimize error of probabilities when both the speaker
and the question index are unseen. This remains an internal, exploratory
benchmark on just four question indices, not an external validation.
"""
from pathlib import Path
import hashlib,json
import numpy as np
from training import id_audio
from learn import cross,group_folds,metrics,dump,plain,raw,sigmoid
from fit_all import PENALTY,ROOT,describe,double_holdout,sample_weights

def candidates(keys):
    assert len(keys)==48
    return {'pause':keys[-5:],'spectrum':keys[-9:-5],'spectralPause':keys[-9:],
            'mfcc':keys[:39],'differences':keys[13:39],'static':keys[:13],'all':keys}

def compare(X,keys,y,g,fold,order,q):
    blocks={}
    use=np.ones(len(y),bool)
    for name,subset in candidates(keys).items():
        xx=X[:,[keys.index(k) for k in subset]]
        r=double_holdout(xx,y,g,fold,order,q,subset,use)
        blocks[name]=describe(r)
    best=min(blocks,key=lambda k:blocks[k]['brier'])
    return best,blocks

def run():
    voice,y,g,side,q=id_audio()
    keys=list(voice);X=np.column_stack(list(voice.values()))
    fold=group_folds(g,side)
    chosen,performance=compare(X,keys,y,g,fold,side,q)
    print('All participants, grouped new prompt Brier', {k:round(row['brier'],4) for k,row in performance.items()},flush=True)
    families=candidates(keys)
    for name,k in families.items():
        xx=X[:,[keys.index(c) for c in k]]
        m,_=cross(xx,y,g,fold,k,PENALTY,sample_weights(side,fold))
        performance[name]['participantOnly']=describe(m['metrics'])
    choices={}
    check={}
    for hold in [False,True]:
        selected={}
        pred=np.full(len(y),np.nan)
        for i in np.unique(fold):
            for question in (np.unique(q) if hold else ['all']):
                test=(fold==i)&((q==question) if hold else True)
                tr=(fold!=i)&((q!=question) if hold else True)
                assert not set(g[test]).intersection(g[tr])
                if hold:assert not set(q[test]).intersection(q[tr])
                name,_=compare(X[tr],keys,y[tr],g[tr],fold[tr],side[tr],q[tr])
                selected[f'{i}-{question}']=name
                k=families[name]
                xx=X[:,[keys.index(j) for j in k]]
                m,_=cross(xx[tr],y[tr],g[tr],fold[tr],k,PENALTY,sample_weights(side[tr],fold[tr]))
                pred[test]=sigmoid(raw(m,xx[test]))
            print('outer fold',i,'new question',hold,flush=True)
        assert np.isfinite(pred).all()
        mode='newQuestions' if hold else 'participantOnly'
        choices[mode]=selected
        check[mode]=describe(metrics(y,pred))
        print(mode,selected,check[mode],flush=True)
    out={'families':performance,'chosen':chosen,'selectedInsideFolds':choices,'nestedMetrics':check,
         'criterion':'minimum Brier score with both speakers and question indices held out', 'penalty':PENALTY}
    dump(out,ROOT/'selection.json')
if __name__=='__main__':run()

