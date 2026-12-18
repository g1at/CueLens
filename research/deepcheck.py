"""Run every deployable model and its challenger through the actual JS."""
from deepfit import Data,read,CDIR,ROOT,MODES,BRANCH,estimate,transform
from deepexport import unpack,arraydict
from learn import dump
import json,subprocess
def run():
    data=Data()
    models=read('deployed.json')
    out={}
    for k in MODES:
        m=models[k];raw=read(CDIR/('nn-'+k+'.json'))
        assert raw['stamp']==data.source
        x,t,keys,eligible=data.matrix(k,'differences')
        x=x[eligible];t=t[eligible]
        scores=transform(estimate(unpack(raw),x,t),arraydict(raw['cal']))
        v,s,a=BRANCH[k]
        payload=dict(key=k,model=m,x=x.tolist(),seq=t.tolist(),voice=a,body=v>27,arms=v==53,
                     targets={name:scores[meth].tolist() for name,meth in [('oldProb','linear'),('altProb',m['challenger']),('prob',m['engine'])]})
        out[k]=json.loads(subprocess.check_output(['node',str(ROOT/'deepcheck.cjs')],input=json.dumps(payload,allow_nan=False,separators=(',',':')).encode()))
        print(k,out[k],flush=True)
    dump(out,ROOT/'neural-parity.json')
if __name__=='__main__':run()
