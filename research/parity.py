"""Independent vectorized NumPy check of the streaming acoustic descriptors."""
import numpy as np, json,subprocess,sys
from pathlib import Path
root=Path(__file__).resolve().parent
app=root.parent/'tests'
sample=app/'fixtures'/'speech.pcm'
x=np.fromfile(sample,dtype='<i2').astype(float)/32768
frames=np.lib.stride_tricks.sliding_window_view(np.pad(x,(1024,0)),2048)[::512]
mag=np.abs(np.fft.rfft(frames*np.hanning(2049)[:-1]))
freq=np.fft.rfftfreq(2048,d=1/16000)
def imels(m):
    return np.where(m<15,m*200/3,1000*np.exp((m-15)*np.log(6.4)/27))
edges=imels(np.linspace(0,15+np.log(8)/np.log(6.4)*27,130))
slopes=np.subtract.outer(edges,freq)
steps=slopes/np.r_[np.diff(edges),1][:,None]
up=-steps[:-2]
down=slopes[2:]/np.diff(edges)[1:,None]
tri=np.maximum(0,np.minimum(up,down))*(2/(edges[2:]-edges[:-2]))[:,None]
logs=10*np.log10(np.maximum(mag**2@tri.T,1.e-10))
D=np.cos(np.outer(np.arange(13),np.arange(128)+.5)*(np.pi/128))/8
D[0]/=np.sqrt(2)
coeff=np.maximum(logs,logs.max()-80)@D.T
derivatives=[]
for degree in [1,2]:
    # Direct polynomial least squares, independent from the streaming kernels.
    t=np.arange(-4,5)
    kernel=np.linalg.pinv(np.vander(t,degree+1))[0]*(1 if degree==1 else 2)
    z=np.lib.stride_tricks.sliding_window_view(coeff,9,axis=0)@kernel
    derivatives.append(np.pad(z,((4,4),(0,0)),mode='edge'))
answer={}
for i,arr in enumerate([coeff]+derivatives):
    for j,st in enumerate(np.std(arr,axis=0)):answer[f'c{j}s{i*2+1}']=np.log1p(st)
w=mag/np.maximum(mag.sum(axis=1)[:,None],1.e-12)
centers=w@freq
bw=np.sqrt((w*(freq[None,:]-centers[:,None])**2).sum(1))
roll=freq[np.argmax(w.cumsum(1)>=.85,axis=1)]
zcr=np.sum(np.diff(frames< -1.e-10,axis=1),axis=1)/2048
for k,v in zip(['spectral_centroid','spectral_bandwidth','spectral_rolloff','zcr'],[centers,bw,roll,zcr]):
    answer[k+'Rel']=np.std(v)/max(np.mean(v),1.e-5)
low=(x.reshape(-1,800)**2).mean(1)<1e-5
starts=np.flatnonzero(np.diff(np.r_[0,low,0])==1)
ends=np.flatnonzero(np.diff(np.r_[0,low,0])==-1)
dur=ends-starts;pauses=dur[dur>=4]*.05
n=len(x)/16000
answer.update(pause_ratio=sum(pauses)/n,pause_frequency=len(pauses)/n,avg_pause_duration=pauses.mean() if len(pauses) else 0,longest_pause_duration=max([0.]+list(pauses)),pause_variability=pauses.std()/pauses.mean() if len(pauses) else 0)
actual=json.loads(subprocess.check_output(['node',str(app/'analyze-pcm.cjs'),str(sample)]))
assert set(answer)==set(actual) and len(actual)==48
diff={k:abs(float(v-actual[k])) for k,v in answer.items()}
print('descriptor count',len(answer),'max error',max(diff.values()),'at',max(diff,key=diff.get))
assert max(diff.values())<1e-4
print('PASS: streaming PCM features vs independent FFT and polynomial regression')
