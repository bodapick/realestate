"""Derive public parcel & business verification data from the same SEMAS quarterly archive as shops.py."""
from current import read
from shops import category
from collections import defaultdict,Counter
from pathlib import Path
import csv,io,zipfile,sys,re,gzip,json,math,statistics
ROOT=Path(__file__).resolve().parent/'baseline'
def normal(s):
    return re.sub('[^0-9가-힣a-z]','',s.lower().replace('아파트','').replace('apt',''))
def extract(p):
    names=read('catalog')['names']
    lots={(a[0],a[4],a[5]) for a in names if a[5]}
    points=defaultdict(set)
    possible={}
    with zipfile.ZipFile(p) as z:
        for name in z.namelist():
            if not name.endswith('.csv'):continue
            groups=defaultdict(list)
            with z.open(name) as f:
                reader=csv.reader(io.TextIOWrapper(f,encoding='utf-8-sig'));head=next(reader)
                assert head[29]=='건물관리번호' and head[36]=='호정보'
                for r in reader:
                    if not r or not r[1]:continue
                    try:y,x=round(float(r[-1])*1e5),round(float(r[-2])*1e5)
                    except ValueError:continue
                    lot=(r[13],r[18],r[22]+('-'+r[23] if r[23] and r[23]!='0' else ''))
                    if lot in lots and r[20]=='1':
                        points[lot].add((y,x,r[30],r[31].split(',')[0]))
                    k=category(r[4].strip(),r[6].strip(),r[8].strip())
                    if k is None or '*' in r[1]:continue
                    n,b=r[1].strip(),r[2].strip()
                    label=n+(' '+b if b and b not in n and '*' not in b else '')
                    # Preserve raw rows. Index only possible duplicates sharing a building, unit and fine category.
                    key=(y,x,k,r[7],r[29] or r[31],*r[34:37],normal(n))
                    groups[key].append([r[0],label[:72]])
            for (y,x,k,sub,*_),items in groups.items():
                if len(items)<2:continue
                cell=f'{y//2000}/{x//2000}'
                possible.setdefault(cell,[]).append([y,x,k,items])
            print(name[-13:],len(points),len(possible),flush=True)
    payload={'lots':{'|'.join(key):sorted(arr) for key,arr in points.items()},'pairs':possible,'period':read('stores')['period']}
    (ROOT/'address.json.gz').write_bytes(gzip.compress(json.dumps(payload,ensure_ascii=False,separators=(',',':')).encode(),mtime=0))
if __name__=='__main__':extract(sys.argv[1])
