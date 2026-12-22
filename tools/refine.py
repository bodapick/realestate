"""Supplement the parcel table with unique named buildings and block evidence.
For unresolved addresses export the locality bounds, not a fabricated point.
"""
import gzip,json,sys,collections,math,re,statistics
from parcel import lookup,pos,sources,directions,d,ROOT,delta,dump
from addresses import normal
from current import read
def norm(s):return normal(re.sub(r'\(.*?\)','',s)).replace('주상복합','')
out=json.load(gzip.open(ROOT/'parcels.json.gz'))
lots=json.load(gzip.open(ROOT/'address.json.gz'))['lots']
labels=json.load(gzip.open(sys.argv[2]))
osm=collections.defaultdict(list)
for n,y,x in labels:
    if len(norm(n))>=3:osm[norm(n)].append([y,x])
clusters=collections.defaultdict(list)
for a in d['names']:
    p=out.get(a[2],a[7:9] if a[9]==1 else None)
    if p:clusters[a[0],a[4]].append(p[:2])
road=read('atlas')['residential']
left=[]
for a in d['names']:
    if a[2] in out or a[9]==1:continue
    c,_,id,n,don,lot=a[:6]
    h1,heads=sources(c)
    near=clusters[c,don]
    center=[statistics.median(t) for t in zip(*near)] if near else d['places'][c][2:]
    def ok(pts,limit=600):
        return pts and all(delta(p,pts[0])<limit for p in pts) and delta(center,pts[0])<(6000 if near else 30000)
    pts=[[y/1e5,x/1e5] for y,x,_,_ in lots.get('|'.join([c,don,lot]),[]) if lot[0].isdigit()]
    method='동일 지번 상가'
    if not ok(pts,350):
        pts=[]
        for h in heads:
            for sub in directions(don)+['']:
                for name in {norm(n),n,n.replace('아파트',''),n+'아파트',re.sub(r'\(.*?\)','',n)}:
                    if len(norm(name))<3:continue
                    key='_'.join(x for x in [h,sub,name] if x)
                    for r in lookup(key):
                        if r.get('h1')==h1 and r.get('x') and r.get('y') and delta(pos(r),center)<(5000 if near else 30000):
                            pts.append(pos(r))
        method='주소 건물명'
    if not ok(pts):
        pts=[p for p in osm.get(norm(n),[]) if delta(p,center)<(4500 if near else 18000)]
        method='OSM 건물명'
    if ok(pts):
        out[id]=pts[0]+[method]
    else:left.append(a)
print('unresolved',len(left),'sample',[(a[3],a[4]) for a in left[:6]])
dump(ROOT/'parcels.json.gz',out)
open('../unresolved2.json','w',encoding='utf8').write(json.dumps(left,ensure_ascii=False))

