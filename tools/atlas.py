"""Prepare nationwide search, locations, school catchments and local amenity evidence."""
import json,gzip,math,zipfile,csv,io,re,sys,statistics
from collections import defaultdict,Counter
from pathlib import Path
from current import read,write
from addresses import ROOT,normal
def dump(file,obj):
    file.write_bytes(gzip.compress(json.dumps(obj,ensure_ascii=False,separators=(',',':')).encode(),mtime=0))
def build_stops(file):
    stops=[]
    for row in csv.DictReader(open(file,encoding='cp949')):
        try:y,x=float(row['위도']),float(row['경도'])
        except ValueError:continue
        if 33<y<39 and 124<x<132:
            stops.append([row['정류장명'],round(y,6),round(x,6),row['정류장번호']])
    assert len(stops)>100000
    dump(ROOT/'stops.json.gz',stops)
    print('Stops',len(stops))
def locations(d,db):
    counts=Counter((a[0],a[4],a[5]) for a in d['names'])
    detail={}
    for i,a in enumerate(d['names']):
        key=a[0],a[4],a[5]
        pts=db['lots'].get('|'.join(key),[])
        if not pts or counts[key]>1:continue
        years=a[6]
        matches=[]
        n=normal(a[3])
        for y,x,b,road in pts:
            v=normal(re.sub('상가(동)?$','',b))
            if n and v and (n==v or (min(len(n),len(v))>=4 and (n in v or v in n) and re.findall(r'\d+',n)==re.findall(r'\d+',v))):
                matches.append((y/1e5,x/1e5,road))
        if not matches:continue
        y,x,road=matches[0]
        if any(abs(yy-y)+abs(xx-x)>.003 for yy,xx,_ in matches):continue
        if a[9]==1:
            if math.hypot(a[7]-y,(a[8]-x)*.8)>.006:continue
            source='지번·건물명 대조'
        else:
            if a[9]==2 and math.hypot(a[7]-y,(a[8]-x)*.8)>.03:continue
            d['totals']['geo'+str(a[9])]-=1
            d['totals']['geo1']+=1
            a[7:10]=[y,x,1]
            source='동일 지번 건물 추정'
        detail[a[2]]=[source,road]
    return detail
def link_parcels(d,detail):
    parcel=json.load(gzip.open(ROOT/'parcels.json.gz'))
    fixes=json.loads((ROOT/'locations.json').read_text('utf8'))
    groups=defaultdict(list)
    def dist(a,b):return math.hypot((a[0]-b[0])*111195,(a[1]-b[1])*89000)
    for a in d['names']:
        value=parcel.get(a[2])
        reviewed=fixes.get(a[2])
        if not value and reviewed and reviewed[:3]==a[3:6]:
            y,x,method,road=reviewed[3:7]
            value=[y,x,method]
            if a[9]!=1:detail[a[2]]=['',road]
        if value:
            y,x,method=value
            if not(32<y<40 and 124<x<132):continue
            # Keep the mapped complex centre when consistent with the address point.
            # Avoid silently giving the same apartment both a block and a centre.
            if a[9]!=1 or (dist(a[7:9],[y,x])>800 and method=='지번·도로명'):
                d['totals']['geo'+str(a[9])]-=1
                d['totals']['geo1']+=1
                a[7:10]=[y,x,1]
                detail[a[2]]=[method+' 위치 추정',detail.get(a[2],[None,''])[1]]
        if a[9]==1:groups[a[0],a[4]].append(a[7:9])
    hints={}
    for a in d['names']:
        if a[9]==1:continue
        local=groups[a[0],a[4]]
        if local:
            p=[round(statistics.median(v),6) for v in zip(*local)]
            extent=math.ceil(max(dist(p,q) for q in local))
            hints[a[2]]=p+[max(1200,extent+500),'법정동 주변']
        else:hints[a[2]]=a[7:9]+[4500 if a[9]==2 else 25000,'읍면동' if a[9]==2 else '시군구']
    return hints
def inside(y,x,ring):
    yes=False
    v,u=ring[-1]
    for b,a in ring:
        if (v>y)!=(b>y) and x<(u-a)*(y-b)/(v-b)+a:yes=not yes
        v,u=b,a
    return yes
def buildings(src):
    with zipfile.ZipFile(src) as f:
        data=json.loads(f.read(f.namelist()[0]+'state/building_cache.json'))
    rows={k:[v.get('hhld'),v.get('parking'),re.sub(r'\s*\(.*$','',v.get('road') or ''),str(v.get('useApr') or '')[:4]] for k,v in data.items() if isinstance(v,dict) and v.get('road')}
    dump(ROOT/'buildings.json.gz',rows)
def residential(d,kapt):
    b=json.load(gzip.open(ROOT/'buildings.json.gz'))
    count=Counter('|'.join([a[0],a[4],a[5]]) for a in d['names'])
    specs=defaultdict(list)
    for row in kapt.values():
        if row.get('n') and row.get('hh'):specs[normal(row['n'])].append(row)
    result={}
    for a in d['names']:
        key='|'.join([a[0],a[4],a[5]])
        if count[key]!=1 or not a[5]:continue
        hh,parking,road,year=b.get(key,[None,None,'',''])
        if not year.isdigit() or abs(int(year)-a[6])>1:hh,parking,road=None,None,''
        candidates=[r for r in specs[normal(a[3])] if ' '+a[4]+' '+a[5]+' ' in ' '+(r.get('adr') or '')+' ' and (r.get('use') or '')[:4].isdigit() and abs(int(r['use'][:4])-a[6])<=1]
        if len(candidates)==1:
            r=candidates[0]
            hh,parking=r['hh'],r.get('park') or (parking if hh==r['hh'] else None)
        if road or hh:result[a[2]]=[hh,parking,road]
    return result
def run(src,folder):
    d=read('catalog')
    db=json.load(gzip.open(ROOT/'address.json.gz'))
    assert read('stores')['period']==db['period']
    detail=locations(d,db)
    hints=link_parcels(d,detail)
    print('Addresses',Counter(v[0] for v in detail.values()),flush=True)
    z=zipfile.ZipFile(src);prefix=z.namelist()[0]
    def txt(p):return z.read(prefix+p).decode('utf-8-sig')
    def data(p):return json.loads(txt(p))
    c=data('docs/data/core.json');rail=c['TRANSIT']
    schools=[r[:4] for r in data('docs/data/school.json') if r[2] and r[3]]
    stops=json.load(gzip.open(ROOT/'stops.json.gz'))
    ids=defaultdict(set)
    names={}
    for r in csv.DictReader(io.StringIO(txt('input/school/school_location_20260920.csv'))):
        if r['학교급구분']=='초등학교':
            try:names[r['학교ID']]=[r['학교명'],float(r['위도']),float(r['경도']),r['소재지도로명주소']]
            except ValueError:pass
    for r in csv.DictReader(io.StringIO(txt('input/school/school_hakgu_link_20260920.csv'))):
        if r['학교ID'] in names:ids[r['학구ID']].add(r['학교ID'])
    zones=data('input/school/hakgu.json')
    grid=defaultdict(list)
    for zone in zones:
        for ring in zone['rings']:
            if len(ring)<3:continue
            ys,xs=zip(*ring)
            for u in range(int(min(ys)*50),int(max(ys)*50)+1):
                for v in range(int(min(xs)*50),int(max(xs)*50)+1):
                    grid[u,v].append((zone['id'],ring))
    transit=defaultdict(list)
    for i,(n,y,x,code) in enumerate(stops):transit[int(y*50),int(x*50)].append((y,x,i))
    bytile=defaultdict(list)
    for i,a in enumerate(d['names']):
        if a[9]==1:bytile[int(a[7]*2.5),int(a[8]*2.5)].append((a[7],a[8],a[2]))
    from functools import lru_cache
    tiles=read('stores')['tiles']
    @lru_cache(maxsize=4)
    def raw(tile):
        return read('shops/'+tile) if tile in tiles else {}
    @lru_cache(maxsize=220)
    def cells(iy,ix):
        rows=raw(f'{iy//20}-{ix//20}').get(f'{iy}/{ix}',[])
        # For accessibility, one observation per category per coordinate.
        return [(iy/50+y/100000,ix/50+x/100000,sorted(cats)) for (y,x),cats in grouping(rows).items()]
    def grouping(rows):
        loc=defaultdict(set)
        for y,x,k,*_ in rows:loc[y,x].add(k)
        return loc
    facts={}
    for key in sorted(bytile):
        for y,x,code in bytile[key]:
            iy,ix=int(y*50),int(x*50)
            cos=math.cos(math.radians(y))
            zonesHere=set()
            for zid,ring in grid[iy,ix]:
                if inside(y,x,ring):zonesHere.symmetric_difference_update({zid})
            schoolsHere=sorted(set(s for zid in zonesHere for s in ids[zid]))
            best=[None]*15
            bus=(1001,None)
            for a in range(iy-1,iy+2):
                for b in range(ix-1,ix+2):
                    for v,u,j in transit[a,b]:
                        m=111195*math.hypot(y-v,(x-u)*cos)
                        if m<=1000 and m<bus[0]:bus=(m,j)
                    for v,u,cats in cells(a,b):
                        if abs(y-v)>.0091 or abs(x-u)>.012:continue
                        m=111195*math.hypot(y-v,(x-u)*cos)
                        if m<=1000:
                            for k in cats:
                                if best[k] is None or m<best[k]:best[k]=round(m)
            facts[code]=[schoolsHere,([round(bus[0]),bus[1]] if bus[1]!=None else None),best]
    print('Facts',len(facts),'zones',sum(bool(v[0]) for v in facts.values()),'buses',sum(bool(v[1]) for v in facts.values()),flush=True)
    write('catalog','initCatalog',d)
    write('stops','initStops',stops)
    write('atlas','initAtlas',dict(end=d['months'][-1],period=db['period'],residential=residential(d,data('input/kapt/info.json')),detail=detail,hints=hints,facts=facts,stations=rail['stations'],edges=rail['g'],schools=schools,primary=names,apply=data('input/applyhome/apply.json'),supply=data('input/applyhome/supply.json'),pairs=db['pairs'],busInfo={v[1][1]:stops[v[1][1]][:3] for v in facts.values() if v[1]}))
if __name__=='__main__':
    if sys.argv[1].endswith('.csv'):build_stops(sys.argv[1])
    elif len(sys.argv)>2 and sys.argv[2]=='buildings':buildings(sys.argv[1])
    else:run(sys.argv[1],None)
