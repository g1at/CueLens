"""Check aggregate coefficients using the production JS, without exporting rows."""
import argparse,json,subprocess
import numpy as np
from learn import dump,raw,sigmoid
from training import id_audio
from selection import candidates
import fit_all as fit
from datasets import ROOT
from points import CDIR

def run(pilot=False,audio=False,preview=False):
    prefix='pilot-' if pilot else 'sound-' if audio else 'preview-' if preview else ''
    source=ROOT/(prefix+'models.json')
    models=json.loads(source.read_text())
    s=json.loads((ROOT/'selection.json').read_text())
    rawVoice,y,g,side,q=id_audio()
    fit.voice={k:rawVoice[k] for k in candidates(list(rawVoice))[s['chosen']]}
    fit.labels=y,g,side,q
    landmarks=None if audio else json.loads((CDIR/('partial.json' if pilot or preview else 'windows.json')).read_text())
    if preview:landmarks=fit.complete_windows(landmarks,g)
    out={}
    for key,model in models.items():
        x,keys,eligible=fit.matrix(landmarks,key)
        if pilot:
            ids=set(map(int,landmarks['windows']))
            for i in np.unique(g):
                if not set(np.flatnonzero(g==i)).issubset(ids):eligible[g==i]=False
        x=x[eligible]
        assert model['keys']==keys and np.isfinite(x).all()
        assert len(x)==model['metrics']['n']
        params={k:np.array(model[k]) for k in ['mean','sd','weights','bias']}
        yy=sigmoid(raw(params,x))
        data=dict(model=model,key=key,vectors=x.tolist(),targets=yy.tolist(),voice=key in fit.AUDIO,body=key in fit.BODY,arms=key in fit.ARMS)
        r=json.loads(subprocess.check_output(['node',str(ROOT/'parity-models.cjs')],input=json.dumps(data,separators=(',',':'),allow_nan=False).encode()))
        print(key,r)
        assert r['maxError']<1e-8 and r['n']==len(x)
        out[key]=r
    dump(out,ROOT/(prefix+'parity.json'))
if __name__=='__main__':
    cli=argparse.ArgumentParser()
    cli.add_argument('--pilot',action='store_true')
    cli.add_argument('--audio',action='store_true')
    cli.add_argument('--preview',action='store_true')
    args=cli.parse_args()
    run(args.pilot,args.audio,args.preview)
