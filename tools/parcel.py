"""Link public apartment parcels to address positions. Input is a local gisman/geocoder-kr snapshot.
The exported coordinate table is for non-commercial use under CC BY-NC 4.0.
"""
from current import read
from atlas import dump,ROOT
import json,re,collections,math,gzip,sys,pathlib
import rocksdict
from pyproj import Transformer
from functools import lru_cache
proj=Transformer.from_crs(5179,4326,always_xy=True)
db=rocksdict.Rdict(sys.argv[1],options=rocksdict.Options(raw_mode=True),access_type=rocksdict.AccessType.read_only())
d=read('catalog')
@lru_cache(220000)
def lookup(key):
    raw=db.get(key.encode())
    return json.loads(raw) if raw else []
def sources(c):
    region,county,*_=d['places'][c]
    if c.startswith('4159'):county='화성시'
    if c=='28125':county='중구 동구'
    if c=='28155':county='중구'
    if c in ('28275','28290'):county='서구'
    if c.startswith('4119'):county='부천시'
    if c=='27720':region='경북'
    if c.startswith('12'):region='광주' if county.endswith('구') else '전남'
    parts=[x[:-1] if x!='양구군' else '양구' for x in county.split()]
    return region,list(dict.fromkeys([''.join(parts),*parts]))
def directions(dong):
    parts=dong.split()
    h=re.sub(r'(동|읍|면)$','',parts[0])
    hd=[h,parts[0]]
    if '로' in h or h.endswith('가'):hd+=[re.sub(r'동(?=\d가)','',h),h.replace('로',''),h.replace('가','')]
    if len(parts)==1:return list(dict.fromkeys(hd))
    return list(dict.fromkeys(x+'_'+m for x in hd for m in [parts[-1],re.sub(r'\d','',parts[-1])]))
def lotkeys(no):
    return [no] if '-' in no else [no+'-0',no]
def pos(v):
    lon,lat=proj.transform(v['x'],v['y'])
    return [round(lat,6),round(lon,6)]
def delta(a,b):
    return math.hypot((a[0]-b[0])*111200,(a[1]-b[1])*89000)
def locate(a,road):
    c,_,code,n,dong,no=a[:6]
    region,loc=sources(c)
    match=re.search(r'(\S+(?:로|길)) ([0-9-]+)(?:\s|$)',road)
    center=d['places'][c][2:]
    def keys():
        for head in loc:
            for h in directions(dong):
                for lot in lotkeys(no):yield '지번',head+'_'+h+'_'+lot
            if match:
                for num in lotkeys(match[2]):yield '도로명',head+'_'+match[1]+'_'+num
    matches={}
    for method,key in keys():
        if method in matches:continue
        candidates=[v for v in lookup(key) if v.get('h1')==region and v.get('x') and v.get('y')]
        pts=[pos(v) for v in candidates]
        pts=[p for p in pts if delta(p,center)<85000]
        if pts and all(delta(p,pts[0])<600 for p in pts):
            matches[method]=pts[0]
    if not matches:return
    if len(matches)>1 and delta(*matches.values())>1200:return
    k=next(iter(matches))
    return matches[k]+[k if len(matches)==1 else '지번·도로명']
def build():
    atlas=read('atlas')
    out={}
    for a in d['names']:
        p=locate(a,atlas['residential'].get(a[2],[0,0,''])[2])
        if p:out[a[2]]=p
    todo=[a for a in d['names'] if a[2] not in out and a[9]!=1]
    print('Linked',len(out),'left',len(todo),collections.Counter(a[0] for a in todo).most_common(18))
    print('check',collections.Counter(a[0][:2] for a in todo))
    print('drift',collections.Counter(int(delta(a[7:9],out[a[2]])>1000) for a in d['names'] if a[2] in out and a[9]==1))
    dump(ROOT/'parcels.json.gz',out)
    pathlib.Path('../unresolved.json').write_text(json.dumps(todo,ensure_ascii=False),'utf8')
if __name__=='__main__':build()
