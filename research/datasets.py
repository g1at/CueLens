"""Load public *derived* data. File names, demographics and IDs are never predictors."""
import csv,hashlib,os,zipfile,xml.etree.ElementTree as et,re
import numpy as np
from pathlib import Path
ROOT=Path(__file__).resolve().parent
def check(name,md5):
    p=ROOT/name
    if hashlib.md5(p.read_bytes()).hexdigest()!=md5:raise ValueError(name+' differs from published version')
    return p
def value(s):
    if s=='True':return 1.
    if s=='False':return 0.
    try:return float(s)
    except (ValueError,TypeError):return np.nan
def hri():
    p=ROOT/'HRI_dataset.xlsx'
    with zipfile.ZipFile(p) as z:
        # The workbook container may acquire local metadata. Verify exact XML
        # against the public workbook (MD5 6c171eead8ab2bf155ac9b088f7368f1).
        assert hashlib.sha256(z.read('xl/worksheets/sheet1.xml')).hexdigest()=='3ed453dbfbddc92a492842edb74ba1755f9d8f58a4d93509f58dddff558e2941'
        assert hashlib.sha256(z.read('xl/sharedStrings.xml')).hexdigest()=='d7766418ce1db69fc0234af4d4cd6d9e2e18d4f192aaa6f78efc9e7b8691c98a'
        strings=[n.text for n in et.fromstring(z.read('xl/sharedStrings.xml')).iter() if n.tag.endswith('}t')]
        rows=et.fromstring(z.read('xl/worksheets/sheet1.xml')).find('{*}sheetData')
    def items(row):
        d={}
        for c in row:
            v=c.findtext('{*}v')
            if v is not None:d[re.sub('[0-9]','',c.get('r'))]=strings[int(v)] if c.get('t')=='s' else v
        return d
    columns=items(rows[0])
    keys=list(columns)
    names=[columns[k].removeprefix('avg_face_blendshape_') for k in keys]
    data=[]
    for row in rows[1:]:
        d=items(row)
        if not d:continue
        data.append([value(d.get(k)) for k in keys])
    return names,np.array(data,float)
def indonesia():
    audio=check('audio.csv','99d98f8d8f02d33a7b2dd4cb05a40872')
    meta=check('meta.csv','26bfba8b51de7746d0be504082c12738')
    with meta.open(encoding='utf-8-sig',newline='') as f:
        linked={r['filename']:r for r in csv.DictReader(f)}
    with audio.open(encoding='utf-8-sig',newline='') as f:
        rows=list(csv.DictReader(f))
    labels=np.array([int(r['label']) for r in rows])
    keys=list(rows[0])
    xs=np.array([[value(r[k]) for k in keys] for r in rows])
    group=[];side=[];question=[]
    for idx,r in enumerate(rows):
        m=linked[r['filename']]
        assert int(m['label'])==labels[idx]
        group.append(m['participant_id'])
        side.append(m['side'])
        question.append(m['question_number'])
    group=np.unique(group,return_inverse=True)[1]
    question=np.array(question)
    assert len(rows)==1568 and len(set(group))==196
    for g in set(group):
        assert np.sum(group==g)==8 and np.sum(labels[group==g])==4
        assert all(sorted(labels[(group==g)&(question==k)])==[0,1] for k in np.unique(question))
    return keys,xs,labels,group,np.array(side),np.array(question)
if __name__=='__main__':
    k,a=hri()
    print('HRI',a.shape,k[0],np.unique(a[:,0],return_counts=True))
    print('missing',[(k[i],np.isnan(a[:,i]).sum().item()) for i in range(a.shape[1]) if np.isnan(a[:,i]).sum()][:8])
    print('label changes',np.where(np.diff(a[:,0]))[0][:30], 'unique records',len(np.unique(a,axis=0)))
    for name in ['eyeBlinkLeft','eyeLookOutLeft','jawOpen']+k[-13:]:
        v=a[:,k.index(name)]
        print(name,np.round(np.nanquantile(v,[.05,.5,.95]),5))
    k,a,y,g,side,q=indonesia()
    print('Indonesia',a.shape,np.unique(side,return_counts=True),np.unique(q,return_counts=True))
    print([(n,np.nanpercentile(a[:,k.index(n)],[10,50,90]).round(3).tolist()) for n in k if n.startswith('pause_')])
