"""Create locally readable static data shards from public MOLIT data and R-ONE.
Usage: python tools/prepare.py mirror.zip weekly.xlsx
See README for attribution. No client credentials or network calls.
"""
import sys, csv, re, io, math, datetime, gzip, base64, json, zipfile
from pathlib import Path
from collections import Counter, defaultdict
from statistics import median
from openpyxl import load_workbook

OUT=Path(__file__).resolve().parents[1]/'site'/'data'
OUT.mkdir(exist_ok=True)
z=zipfile.ZipFile(sys.argv[1])
base=z.namelist()[0]
def load(path):
    return z.read(base+path).decode('utf-8-sig')
def pack(name, data, action):
    raw=json.dumps(data,ensure_ascii=False,separators=(',',':'),allow_nan=False).encode()
    encoded=base64.b64encode(gzip.compress(raw,compresslevel=6,mtime=0)).decode()
    (OUT/(name+'.js')).write_text(action+"('"+encoded+"');\n",encoding='utf-8')
def norm(s):
    return re.sub(r'[^가-힣a-z0-9]','',s.lower().replace('아파트','').replace('APT','').replace('아이파크','ipark').replace('자이','xi').replace('이편한세상','e편한세상'))
def idx_data():
    book=load_workbook(sys.argv[2],read_only=True,data_only=True)
    series=[]; dates=[]
    for title in ['매매지수','전세지수']:
        sheet=list(book[title].values)
        values={r[0].date():r for r in sheet if isinstance(r[0],datetime.datetime) and r[1]}
        last=max(values)
        keydates=[last-datetime.timedelta(weeks=k) for k in range(52,-1,-1)]
        if dates and dates!=keydates: raise ValueError('Index dates differ')
        dates=keydates
        labels=[str(x or y or '').strip() for x,y in zip(sheet[1],sheet[2])]
        if labels[93]!='만세' or labels[246]!='제주' or labels[45]!='전남광주' or len(labels)!=249:
            raise ValueError('R-ONE columns changed, inspect before publishing')
        series.append([[round(values[d][i],9) if d in values and isinstance(values[d][i],(int,float)) else None for d in dates] for i in range(len(labels))])
    provinces=[12,45,59,119,132,152,161,167,173,174,182,195,209,218,232,246]
    cities={62:2,65:3,73:3,77:4,83:3,87:2,92:4,109:3,186:4,196:2,210:2,221:2,233:5}
    districts={j:i for i,n in cities.items() for j in range(i+1,i+n+1)}
    idx=[]
    for i in [1,2,3]+list(range(12,len(labels))):
        if not series[0][i][-1] or (i>=12 and labels[i].endswith(('권','권역'))):continue
        prov=labels[max(j for j in provinces if j<=i)] if i>=12 else ''
        city=labels[i]
        if i<12 or i in provinces: city=''
        elif i in districts: city=labels[districts[i]]+'시 '+labels[i]+'구'
        elif i in [52,146,160,172,194,206,207,231]:city+='군'
        elif prov in ('서울','인천','부산','대구','대전','울산') or 54<=i<=58:city+='구'
        else:city+='시'
        idx.append([prov,city or labels[i],0 if i<12 else 1 if i in provinces else 2,series[0][i],series[1][i]])
    return {'dates':[d.isoformat() for d in dates],'idx':idx}
def read_rows(p):
    return csv.reader(io.StringIO(load(p)))
def number(s):
    return int(s.strip().replace(',','') or 0)
def dist(p,q):
    return ((p[0]-q[0])**2+0.65*(p[1]-q[1])**2)**.5*111
info=json.loads(load('docs/data/core.json'))
metadata=info['meta']
dates=metadata['months'][-36:]
assert len(dates)==36 and all(re.fullmatch(r'\d{6}',s) for s in dates)
codes=dict(r.split('\t') for r in load('input/sgg_codes.tsv').splitlines() if '\t' in r)
districts={r['c']:[r['s'],r['f'],r['lat'],r['lng']] for r in info['LEAF']}
districts.setdefault('43740',['충북','영동군',36.1645,127.8245])
files=defaultdict(set)
for n in z.namelist():
    found=re.fullmatch(r'input/(molit|rent)/(\d{5})_(\d{6})\.csv',n[len(base):])
    if found:files[found[1],found[2]].add(found[3])
region_codes=sorted({c for t,c in files if t=='molit'})
assert len(region_codes)>=250
osm=defaultdict(dict)
towns=defaultdict(list)
for area in json.loads(load('input/osm/osm_admin.json')):
    if area['lv']>=7:
        a,b,c,d=area['bbox']
        towns[area['name']].append([round((a+c)/2,6),round((b+d)/2,6),2])
for s,kind,lat,lon,area in list(read_rows('input/osm/osm_apts.csv'))[1:]:
    k=norm(s)
    if len(k)>=3:osm[k][float(lat),float(lon)]=int(float(area or 0))
def locate(name,dong,p,ref):
    # OSM matches from the source carry flag 1. Flag 2 is a neighbourhood only.
    if p and p[2]==1:return p
    k=norm(name)
    if len(k)>=3:
        pref=[norm(dong.split()[-1][:-1]),norm(ref[1].split()[0][:-1])]
        if ref[1]=='송파구': pref+=['잠실','송파']
        pts=set()
        for key in [k]+[a+k for a in pref]:
            for q in osm.get(key,{}):
                if dist(q,p or ref[2:]) < (1.9 if p else 5.0):pts.add(q)
        if len(pts)==1:return [*pts.pop(),1]
    return p or [*ref[2:],0]
summary=[]; totals=Counter(); codes_used={}
def unpack(code):
    s=(OUT/(code+'.js')).read_text(encoding='utf-8')
    return json.loads(gzip.decompress(base64.b64decode(s.split("'")[-2])))
def summarize(rr):
    rr.sort(key=lambda x:-x[0])
    if not rr:return None
    return [rr[0][0],rr[0][1],rr[0][2],sum(a[0]//100>=int(dates[-12]) for a in rr)]
seen=defaultdict(list)
for code in region_codes:
    assert code.isdigit() and len(code)==5
    geo=defaultdict(list)
    try:
        for a in json.loads(load(f'docs/data/apt/{code}.json')):
            if a[5]:geo[a[2],norm(a[1])].append(a[5])
    except KeyError:pass
    apts={};identities=defaultdict(set)
    for t,kind in enumerate(['molit','rent']):
        months=dates if t==0 else dates[-12:]
        if not set(months)<=files[kind,code]:raise ValueError('Missing monthly files for '+code)
        for m in reversed(months):
            rows=read_rows(f'input/{kind}/{code}_{m}.csv')
            header=next(rows,None)
            if not header:continue
            if header[3]!='aptSeq' or header[-1]!='jibun':raise ValueError(header)
            for r in rows:
                if not r:continue
                if t==0 and (r[11].strip() or r[12].strip()):totals['cancel']+=1;continue
                if t and number(r[6])!=0:continue
                dong,name,seq,area=r[1:5]
                if not name.strip() or not area or not r[5] or not r[8+t]:continue
                area=round(float(area),4)
                amount=number(r[5]); day=number(r[8+t])
                if amount<=0 or area<=0:continue
                date=int(m)*100+day
                location=(dong.strip(),name.strip(),r[-1].strip())
                key=seq.strip()
                if key:identities[location].add(key)
                elif len(identities[location])==1:key=next(iter(identities[location]))
                else:key=code+'_'+dong+'_'+r[-1]+'_'+name
                apt=apts.setdefault(key,[name.strip(),dong.strip(),r[-1].strip(),number(r[10+t]),[],[]])
                apt[4+t].append([date,area,amount,number(r[9+t]),int(r[13]=='직거래') if not t else {'신규':1,'갱신':2}.get(r[12].strip(),0)])
                totals[kind]+=1
    if not apts:continue
    region=districts[code]
    codes_used[code]=[region[0],region[1],round(region[2],5),round(region[3],5)]
    area_points={k[0]:v[0] for k,v in geo.items() if v[0][2]==2}
    bb=next((r.get('bb') for r in info['LEAF'] if r['c']==code),None)
    payload=[]
    for key,(name,dong,lot,year,sales,rents) in sorted(apts.items()):
        points=geo[dong,norm(name)]
        point=points[0] if len(points)==1 else area_points.get(dong)
        if not point and bb and len(dong.split())==1:
            candidates=[pt for pt in towns[dong] if bb[0]<=pt[0]<=bb[2] and bb[1]<=pt[1]<=bb[3]]
            if len(candidates)==1:point=candidates[0]
        p=locate(name,dong,point,region)
        totals['geo'+str(p[2])]+=1
        summary.append([code,len(payload),key,name,dong,lot,year,*p,summarize(sales),summarize(rents)])
        seen[key].append(summary[-1])
        payload.append([sales,rents])
    pack(code,payload,f"loadArea.bind(null,'{code}')")
    if len(codes_used)%50==0:print('Areas',len(codes_used),totals,flush=True)
for key,entries in seen.items():
    if len(entries)==1: continue
    # Boundary-spanning complexes can be reported under more than one code.
    target=next(e for e in entries if e[0]==key.split('-')[0])
    block=unpack(target[0])
    for e in entries:
        if e==target: continue
        assert e[3:6]==target[3:6]
        other=unpack(e[0])
        for t in [0,1]:
            joined=block[target[1]][t]
            joined.extend(other[e[1]][t])
            target[10+t]=summarize(joined)
        totals['geo'+str(e[9])]-=1
        summary.remove(e)
        other[e[1]]=[[],[]]
        pack(e[0],other,f"loadArea.bind(null,'{e[0]}')")
    pack(target[0],block,f"loadArea.bind(null,'{target[0]}')")
if len(summary)<30000:raise ValueError('Incomplete data')
pack('catalog',{'months':dates,'places':codes_used,'names':summary,'totals':dict(totals),
     'mirror':base.rstrip('/').split('-')[-1],'official':metadata.get('official',[]),'built':str(metadata['built'])[:10],**idx_data()},'initCatalog')
print('Done',len(summary),len(codes_used),totals)
