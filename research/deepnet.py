"""Small multi-branch neural networks. Pure NumPy training and backprop.
No model download. Visual trajectory input is a 12 x D matrix per clip.
Shapes are (examples, channels), weights (in, out). For reproducibility set
OPENBLAS_NUM_THREADS=1 and OMP_NUM_THREADS=1 before starting Python.
"""
import numpy as np
from learn import sigmoid,logit
SEEDS=(1247,9601,41081)
STEPS=96
BATCH=192
REG=.003
def normalize(x,t,w):
    w=w/w.sum()
    exists=np.isfinite(x)
    count=(exists.T@w).clip(1.e-10)
    center=(np.where(exists,x,0.).T@w)/count
    dx=np.where(exists,x-center,0.)
    sd=np.sqrt((dx**2).T@w/count).clip(1.e-6)
    scale=[]
    if t.shape[-1]:
        valid=np.isfinite(t)
        scale=np.sqrt(np.where(valid,t**2,0.).mean(axis=1).T@w /
                      (valid.mean(axis=1).T@w).clip(1.e-10)).clip(.025)
    return dict(mean=center,sd=sd,tscale=np.array(scale))

def features(norm,x,t):
    z=np.clip(np.nan_to_num((x-norm['mean'])/norm['sd']),-3.,3.)
    seq=np.clip(np.nan_to_num(t/norm['tscale']),-3.,3.)
    # Valid convolution of width 3, stride 1, expressed as a matrix product.
    blocks=np.concatenate([seq[:,i:i+10,:] for i in range(3)],axis=-1)
    return np.ascontiguousarray(z),np.ascontiguousarray(blocks)

def initialise(d,v,s,rng,dtype):
    p={}
    def start(k,a,b,scale=1.):
        p[k]=rng.normal(0,scale*np.sqrt(2/(a+b)),size=(a,b)).astype(dtype)
        p[k+'b']=np.zeros(b,dtype=dtype)
    mid=0
    if v:
        start('visual',v,16);mid+=16
    if d>v:
        start('audio',d-v,24);mid+=24
    if s:
        start('conv',s*3,8,.84);mid+=16
    start('joint',mid,16)
    start('hidden',16,8)
    start('out',8,1,.52)
    p['skip']=np.zeros((d,1),dtype=dtype)
    return p

def forward(p,x,t,drop=None):
    v=len(p['visual']) if 'visual' in p else 0
    state=[];conv=None
    if v:state.append(np.tanh(x[:,:v]@p['visual']+p['visualb']))
    if v<x.shape[1]:state.append(np.tanh(x[:,v:]@p['audio']+p['audiob']))
    if 'conv' in p:
        conv=np.tanh(t.reshape(-1,t.shape[2])@p['conv']+p['convb']).reshape(len(x),10,-1)
        state.extend((conv.mean(axis=1),(conv**2).mean(axis=1)))
    merged=np.concatenate(state,axis=1)
    if drop is not None:merged*=drop
    h=np.tanh(merged@p['joint']+p['jointb'])
    j=np.tanh(h@p['hidden']+p['hiddenb'])
    z=(j@p['out']+p['outb']+x@p['skip'])[:,0]
    return z,(x,t,state,conv,merged,h,j,drop)

def backward(p,cache,dz):
    x,t,state,conv,merged,h,j,drop=cache
    g={}
    def linear(name,a,derivative,propagate=True):
        g[name]=a.T@derivative
        g[name+'b']=derivative.sum(axis=0)
        if propagate:return derivative@p[name].T
    dz=dz[:,None]
    g['skip']=x.T@dz
    dh=linear('out',j,dz)*(1-j*j)
    dh=linear('hidden',h,dh)*(1-h*h)
    dm=linear('joint',merged,dh)
    if drop is not None:dm*=drop
    v=len(p['visual']) if 'visual' in p else 0
    i=0;off=0
    for name,xx in (('visual',x[:,:v]),('audio',x[:,v:])):
        if name not in p:continue
        r=state[i];width=r.shape[1]
        linear(name,xx,dm[:,off:off+width]*(1-r*r),False)
        i+=1;off+=width
    if conv is not None:
        width=conv.shape[-1]
        dc=(dm[:,None,off:off+width]+2*conv*dm[:,None,off+width:])*.1
        linear('conv',t.reshape(-1,t.shape[2]),(dc*(1-conv*conv)).reshape(-1,width),False)
    return g

def loss_derivative(z,y,w,pairs=0.):
    # BCE with mild smoothing. For paired batches the first and second
    # halves are opposite labels on the same question from the same person.
    w=w/w.sum()
    der=(sigmoid(z)-(.02+.96*y))*w
    if pairs:
        n=len(y)//2
        a=(sigmoid(z[:n]-z[n:])-(.02+.96*y[:n]))*(w[:n]+w[n:])
        der*=1-pairs
        der[:n]+=pairs*a
        der[n:]-=pairs*a
    return der

def pairing(group,q,y):
    links={};other=np.full(len(y),-1,dtype=int)
    for j,k in enumerate(zip(group,q)):
        if k in links:
            i=links[k];assert other[i]<0 and y[i]!=y[j]
            other[i],other[j]=j,i
        else:links[k]=j
    return other

def whiten(x,v,w):
    if x.shape[1]==v:return None
    a=x[:,v:]
    c=a.T@((w/w.sum())[:,None]*a)
    s,u=np.linalg.eigh(c)
    return (u*(.75*np.maximum(0.,s)+.25)**(-.5))@u.T

def train(x,t,y,w,v,person,q,seed,temporal=False,steps=STEPS):
    # All transforms are estimated on the supplied training rows only.
    rng=np.random.default_rng(seed)
    transform=whiten(x,v,w) if temporal else None
    x=x.astype(np.float32)
    if transform is not None:x[:,v:]=x[:,v:]@transform
    t=t.astype(np.float32)
    y=y.astype(np.float32);w=w.astype(np.float32)
    mate=pairing(person,q,y)
    use=np.flatnonzero(mate>=0)
    paired=temporal and len(use)>BATCH//2
    p=initialise(x.shape[1],v,t.shape[2]//3 if temporal else 0,rng,np.float32)
    m={k:np.zeros_like(a) for k,a in p.items()}
    b={k:np.zeros_like(a) for k,a in p.items()}
    for step in range(1,steps+1):
        # Preserve the training marginal for unpaired observations. For
        # visual-only data a pairing loss never excludes all singletons.
        pair=paired and (len(use)==len(y) or step%2==0)
        if pair:
            ids=use[rng.integers(len(use),size=BATCH//2)]
            ids=np.r_[ids,mate[ids]]
        else:ids=rng.integers(len(y),size=BATCH)
        xx=x[ids]
        xx*=((rng.random(xx.shape,dtype=np.float32)>.09)/.91).astype(np.float32)
        drop=((rng.random((len(ids),p['joint'].shape[0]),dtype=np.float32)>.18)/.82).astype(np.float32)
        z,cache=forward(p,xx,t[ids] if temporal else None,drop)
        der=loss_derivative(z,y[ids],w[ids],.3 if pair else 0.)
        grad=backward(p,cache,der)
        # Adam, cosine decay and L2 penalty. Bias terms are unpenalized.
        rate=.008*(.65+.35*np.cos(np.pi*(step-1)/steps))
        rate*=np.sqrt(1-.999**step)/(1-.9**step)
        for k,a in p.items():
            d=grad[k]
            if a.ndim==2:d+=a*(REG if k!='skip' else REG*2)
            m[k]*=.9;m[k]+=.1*d
            b[k]*=.999;b[k]+=.001*(d*d)
            a-=rate*m[k]/(np.sqrt(b[k])+1e-8)
    p={k:a.astype(float) for k,a in p.items()}
    if transform is not None:
        # Fold the linear acoustic transform into both input projections.
        p['audio']=transform@p['audio']
        p['skip'][v:]=transform@p['skip'][v:]
    assert all(np.isfinite(a).all() for a in p.values())
    return p

def fit_bank(x,t,y,w,v,person,q,seeds=SEEDS,steps=STEPS):
    norm=normalize(x,t,w)
    xx,tt=features(norm,x,t)
    bank={}
    for temporal in ([False,True] if v else [False]):
        bank['temporal' if temporal else 'dense']=[
            train(xx,tt,y,w,v,person,q,seed+int(temporal)*23,temporal,steps) for seed in seeds]
    return dict(**norm,bank=bank)

def logits(model,x,t):
    xx,tt=features(model,x,t)
    return np.column_stack([np.mean([forward(p,xx,tt)[0] for p in nets],axis=0) for nets in model['bank'].values()])

def gradient_test():
    rng=np.random.default_rng(83)
    largest=0.
    for d,v,s in [(7,3,2),(7,3,0),(4,0,0),(5,5,3)]:
        x=rng.normal(size=(8,d))
        t=rng.normal(size=(8,10,s*3))
        p=initialise(d,v,s,rng,float)
        y=np.r_[np.ones(4),np.zeros(4)]
        w=rng.uniform(.2,2,size=4);w=np.r_[w,w];w/=w.sum()
        drop=(rng.uniform(size=(8,len(p['joint'])))>.17)/.83
        z,cache=forward(p,x,t,drop)
        gradients=backward(p,cache,loss_derivative(z,y,w,.3))
        def check():
            z=forward(p,x,t,drop)[0]
            zz=z[:4]-z[4:]
            return .7*(w@(np.logaddexp(0,z)-(.02+.96*y)*z))+.3*(2*w[:4]@(np.logaddexp(0,zz)-.98*zz))
        for k,a in p.items():
            for idx in rng.choice(a.size,min(a.size,8),replace=False):
                base=a.flat[idx];eps=1.e-5
                a.flat[idx]=base+eps;left=check()
                a.flat[idx]=base-eps;right=check()
                a.flat[idx]=base
                error=abs((left-right)/(2*eps)-gradients[k].flat[idx])
                largest=max(largest,error)
    print('Maximum gradient difference',largest)
    assert largest<1.e-7

if __name__=='__main__':gradient_test()

