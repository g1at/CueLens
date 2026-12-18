"""Feed the same JS signal extraction code used in the real time product.
Clip IDs and timestamps are used for window alignment only.
"""
from datasets import ROOT,indonesia
from points import POINTS, CDIR, N, EXPECTED, SIZE
import numpy as np
import json, subprocess, sys
def run(partial=False):
    srcs=sorted(CDIR.glob('frames-*.npz'))
    if partial:
        count=next((int(a.split('=')[1]) for a in sys.argv[1:] if a.startswith('--first-blocks=')),len(srcs))
        assert 0<count<=len(srcs)
        srcs=srcs[:count]
    assert all(s.name==f'frames-{i:03d}.npz' for i,s in enumerate(srcs))
    if not partial:
        meta=json.loads((CDIR/'landmark_source.json').read_text())
        assert len(srcs)==N and meta['md5']==EXPECTED and meta['bytes']==SIZE
    k,a,targets,g,side,q=indonesia()
    durations=a[:,k.index('audio_duration')]
    items={};carry=None
    seen=[];previous=None;expected_frame=0
    for ib in range(0,len(srcs),10):
        xx=[]
        if carry is not None:xx.append(carry)
        for s in srcs[ib:ib+10]:
            with np.load(s) as d:
                ids=d['id']
                for item,frame in ids:
                    if item!=previous:
                        seen.append(int(item));previous=item;expected_frame=0
                    assert frame==expected_frame,(int(item),int(frame),expected_frame)
                    expected_frame+=1
                xx.append(np.column_stack([ids,d['xy'].reshape(len(ids),-1)]).astype('<f4'))
        x=np.concatenate(xx)
        if ib+10<len(srcs) or partial:
            pending=int(x[-1,0])
            carry=x[x[:,0]==pending];x=x[x[:,0]!=pending]
        if not len(x):continue
        for i in np.unique(x[:,0]).astype(int):
            mask=x[:,0]==i
            last=x[mask,1].max()
            # Videos are numbered per frame. The public table has no clock.
            # Estimate the nearest plausible frame rate from clip duration.
            fps=(last+1)/max(durations[i],.1)
            rate=60 if fps>49 else 30
            x[mask,1]/=rate
        extra=['--deep'] if '--deep' in sys.argv else []
        res=json.loads(subprocess.check_output(['node',str(ROOT/'extract.cjs'),json.dumps(POINTS),*extra],input=x.astype('<f4').tobytes()))
        assert not set(items).intersection(res['windows'])
        items.update(res['windows'])
    if not partial:
        assert set(map(int,items))==set(range(len(g)))
        assert sorted(seen)==list(range(len(g)))
    print('blocks',len(srcs),'clips',len(items),'time bins',sum(v['frames'] for v in items.values()))
    for field in ['face','gaze','pose']:
        vv=np.array([r[field]/r['frames'] for r in items.values()])
        print(field,'mean',round(vv.mean(),3),'fractions (10/50/90th percentiles)',np.quantile(vv,[.1,.5,.9]).round(3))
    for field in ['center','first','last','early']:
        ids=np.array([int(i) for i,r in items.items() if r[field] and r[field]['eyes']],int)
        body=sum(1 for i,r in items.items() if r[field] and r[field]['body'])
        arms=sum(1 for i,r in items.items() if r[field] and r[field]['arms'])
        print(field,'eyes',len(ids),'body',body,'arms',arms,'eyes positive',targets[ids].sum(),'eyes people',len(set(g[ids])))
    out={'keys':res['keys'],'nFace':res['nFace'],'nBody':res['nBody'],'windows':items,'blocks':len(srcs)}
    filename='partial.json' if partial else 'deep-windows.json' if '--deep' in sys.argv else 'windows.json'
    (CDIR/filename).write_text(json.dumps(out,separators=(',',':')))
    return out
if __name__=='__main__':run('--partial' in sys.argv)
