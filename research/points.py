"""Stream the public derived landmark table to a small numeric working set.
Only the coordinate pairs used by features are kept. No original videos needed.
Python 3.12, NumPy, curl. No third-party executable is downloaded or launched.
"""
import concurrent.futures as cf, os,sys,hashlib,csv,re,json,time,subprocess
from pathlib import Path
import numpy as np
ROOT=Path(__file__).resolve().parent
CDIR=ROOT/'derived'
URL='https://zenodo.org/records/17421590/files/LandmarkDataset.csv?download=1'
SIZE=18048818620
EXPECTED='33a6c4796880b95f179af3c524a962e9'
BLOCK=32*1024*1024
N=(SIZE+BLOCK-1)//BLOCK
# Positions follow MediaPipe order (column names in this release are not reliable).
POINTS=[0,1,4,10,13,14,17,33,46,52,55,61,63,66,70,78,93,105,107,127,133,144,145,152,153,158,159,160,168,172,195,199,234,263,276,282,285,291,293,296,300,308,323,334,336,356,362,373,374,380,385,386,387,397,454,468,473,478,489,490,491,492,493,494,501,502]
COLS=[2+3*k+d for k in POINTS for d in (0,1)]
def read_refs():
    b=(ROOT/'audio.csv').read_bytes()
    assert hashlib.md5(b).hexdigest()=='99d98f8d8f02d33a7b2dd4cb05a40872'
    rows=list(csv.DictReader(b.decode('utf-8-sig').splitlines()))
    names={Path(r['filename']).stem:(i,int(r['label'])) for i,r in enumerate(rows)}
    assert len(names)==1568
    return names
def parse_lines(lines,refs):
    data=[];indices=[]
    for line in lines:
        if not line:continue
        row=line.split(b',')
        if row[0]==b'Video_Name':continue
        if len(row)!=1538:raise ValueError('Unexpected column count: '+str(len(row)))
        idx,y=refs[row[0].decode()]
        assert int(float(row[-3]))==y
        indices.append((idx,int(float(row[1]))))
        data.append([float(row[j]) if row[j] else 0. for j in COLS])
    return np.array(indices,dtype=np.int32),np.array(data,dtype=np.float32).reshape(len(data),len(POINTS),2)
def fetch(index):
    start=index*BLOCK;end=min(SIZE,start+BLOCK)-1
    out=bytearray()
    failures=0
    while start+len(out)<=end:
        left=start+len(out)
        args=['curl.exe' if os.name=='nt' else 'curl','--fail','--silent','--show-error','--location','--connect-timeout','25','--max-time','720','--speed-limit','9000','--speed-time','60','-H','Accept-Encoding: identity','--range',f'{left}-{end}','--dump-header','-',URL]
        result=subprocess.run(args,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
        packet=result.stdout
        m=re.search(rb'(?i)content-range: bytes (\d+)-(\d+)/(\d+)',packet[:12000])
        if m and tuple(map(int,m.groups()))==(left,end,SIZE):
            pos=packet.find(b'\r\n\r\n',m.end())
            if pos<0:raise RuntimeError('Bad content delimiter')
            chunk=packet[pos+4:]
            if 0<len(chunk)<=end-left+1:
                out.extend(chunk)
                if len(chunk)>100000:failures=0;continue
        failures+=1
        if failures>7:raise RuntimeError(f'block {index}: repeated fetch failure {result.returncode} {result.stderr[:150]!r}')
        retry=re.search(rb'(?i)retry-after: (\d+)',packet[:12000])
        time.sleep(max(int(retry[1]) if retry else 0,min(90,3**failures)))
    return bytes(out)
def run(local=None,workers=5):
    CDIR.mkdir(exist_ok=True)
    refs=read_refs()
    start_time=time.monotonic()
    seen=0
    checksum=hashlib.md5()
    tail=b''
    with cf.ThreadPoolExecutor(max_workers=workers) as exe, (CDIR/'progress.txt').open('w',encoding='utf8') as report:
        def part(i):
            if local is None:return fetch(i)
            with open(local,'rb') as f:
                f.seek(BLOCK*i);return f.read(BLOCK)
        jobs={i:exe.submit(part,i) for i in range(workers+2)}
        for i in range(N):
            block=jobs.pop(i).result()
            if i+workers+2<N:jobs[i+workers+2]=exe.submit(part,i+workers+2)
            assert len(block)==min(BLOCK,SIZE-i*BLOCK)
            checksum.update(block)
            lines=(tail+block).split(b'\n')
            tail=lines.pop() if i!=N-1 else b''
            a,p=parse_lines(lines,refs)
            seen+=len(a)
            np.savez_compressed(CDIR/f'frames-{i:03d}.npz',id=a,xy=p)
            msg=f'{i+1}/{N}  frames={seen}  last={a[-1,0]}  seconds={time.monotonic()-start_time:.2f}  sha256={hashlib.sha256(block).hexdigest()}'
            print(msg,file=report,flush=True)
            if i%12==0:print(msg,flush=True)
    info={'expected':EXPECTED,'md5':checksum.hexdigest(),'bytes':SIZE,'frames':seen,'points':POINTS}
    (CDIR/'landmark_source.json').write_text(json.dumps(info,indent=2))
    assert checksum.hexdigest()==EXPECTED
    print('Verified:',checksum.hexdigest(),seen,flush=True)
if __name__=='__main__':
    run(sys.argv[1] if len(sys.argv)>1 else None)
