"""KRIC datasets 900 and 32. Recompile weekday rail only, leave bus shards intact.
python tools/rail.py [local train.xlsx station.xlsx]  or  python tools/rail.py --update
"""
import base64, collections, gzip, hashlib, io, json, math, re, sys, urllib.request
from pathlib import Path
from current import read,write,DATA

ALIAS = dict(x.split('=') for x in """
신판교=판교 신이매=이매 경광주=경기광주 도예촌=신둔도예촌 세종릉=세종대왕릉
1지청=청량리 1동대=동대문 1종로=종로3가 지하서=서울 동두중=동두천중앙 평지제=평택지제 쌍용나=쌍용
온양온=온양온천 디엠시=디지털미디어시티 1양원=양원 1양정=양정 효창공=효창공원앞
3수서=수서 3도곡=도곡 3옥수=옥수 3을지=을지로3가 3종로=종로3가 3충무=충무로 금호3=금호
3대곡=대곡 4서울=서울 4동운=동대문역사문화공원 4동대=동대문 4이촌=이촌 4충무=충무로 4창동=창동
과천청=정부과천청사 평촌동=평촌 미아4=미아사거리 당고개=불암산 별가람=별내별가람
신길온=능길 신수원=수원 신인천=인천 로데오=압구정로데오 신김포=김포공항 신소사=소사
신신천=신천 신신현=신현 신초지=초지 시흥청=시흥시청 부교대=교대 거제해=거제해맞이 부산원=부산원동 항공대=한국항공대 센럴파크=센트럴파크 명덕3=명덕 청라언덕3=청라언덕
금남4가=금남로4가 금남5가=금남로5가 양동=양동시장 컨벤션=김대중컨벤션센터
""".split())
def line(text):
    v=re.sub('수도권|경량도시철도|도시철도|광역철도|지하철| ','',text)
    if re.fullmatch('[1-9]호선',v):return '서울'+v
    return dict(경인선='서울1호선',경부선='서울1호선',경원선='서울1호선',장항선='서울1호선',일산선='서울3호선',
        안산과천선='서울4호선',진접선='서울4호선',우이신설선='우이신설경전철',의정부='의정부경전철',
        수인선='수인분당선',분당선='수인분당선',김포골드라인='김포도시철도',김포='김포도시철도',
        에버라인='용인경전철',인천국제공항선='공항철도').get(v,v)
def norm(v):
    return re.split('[（(]',str(v).replace(' ',''))[0].removesuffix('역')
def seconds(s):
    m=re.fullmatch(r'(\d{1,2}):([0-5]\d)(?::([0-5]\d))?',s.strip())
    if m and int(m[1])<=29:return int(m[1])*3600+int(m[2])*60+int(m[3] or 0)
def decode(raw):
    return dict(re.findall(r'([A-Z]?\d+)[-+]\s*([^+,/]+)',raw))
def runs(tt):
    single=collections.defaultdict(list)
    for train,code,label,first,last,kind,day,names,arr,dep,date in tt:
        if label=='에버라인' or day!='평일' or date[:10]<'2025-01-01':continue
        name=line(label)
        if label=='경부선' and {first,last}&{'구미','경산','동대구','대구','왜관','사곡','서대구'}:name='대경선'
        if '-' not in names:
            single[name,date[:10],kind,train,first,last].append((names,seconds(arr),seconds(dep)))
        else:
            # Prefer Korail's newer, second-precision records for shared through services.
            if name in ('서울1호선','서울3호선','서울4호선'):continue
            ns,aa,dd=map(decode,(names,arr,dep))
            if len(ns)<2:continue
            values=[(n,seconds(aa.get(k,'')),seconds(dd.get(k,''))) for k,n in ns.items()]
            yield name,date[:10],kind,values,False
    for (name,date,kind,*_),arr in single.items():yield name,date,kind,arr,True

def compile_rail(net,tt,ss):
    stations=collections.defaultdict(dict)
    for r in ss:
        try:y,x=float(r[9]),float(r[10])
        except (ValueError,TypeError):continue
        if 33<y<39 and 124<x<132:stations[line(r[3])][norm(r[1])]=(round(y*1e5),round(x*1e5))
    # Resolve mismatched homonyms and station displacements against a separate station index.
    corrections={('경의중앙선','양원'):(3760658,12710793), ('서울4호선','이촌'):(3752244,12697336),
                 ('서울5호선','마곡'):(3756025,12682475), ('동해선','동래'):(3519720,12909133)}
    for (l,n),xy in corrections.items():
        if n in stations[l] and math.dist(xy,stations[l][n])>750:stations[l][n]=xy
    for l in ['경춘선','수인분당선','경의중앙선']:
        for n in ['청량리','회기','왕십리','용산','서울']:
            for src in ['서울1호선','경의중앙선']:
                if n in stations[src]:stations[l].setdefault(n,stations[src][n])
    for n in ['서빙고','옥수','응봉','이촌','한남']:
        stations['경의중앙선'][n]=stations['서울1호선'][n]
    stations['서울2호선']['까치산']=stations['서울5호선']['까치산']
    for n in ['일산','풍산','백마','곡산','대곡','능곡']:
        if n in stations['경의중앙선']:stations['서해선'].setdefault(n,stations['경의중앙선'][n])
    base=net.setdefault('originalStops',len(net['stops']))
    stops=net['stops']=net['stops'][:base]
    new={}
    def locate(l,n):
        n=norm(n)
        n=ALIAS.get(n,n)
        db=stations[l]
        if n not in db and len(n)>=3:
            match=[v for v in db if v.startswith(n)]
            if len(match)==1:n=match[0]
        if n not in db:return
        if (l,n) not in new:
            new[l,n]=len(stops)
            stops.append([n+'역',*db[n],1])
        return new[l,n]
    missing=collections.defaultdict(set)
    patterns=collections.defaultdict(set)
    for l,date,kind,data,single in runs(tt):
        pts=[]
        def finish():
            if len(pts)>=2:
                label=l+(' '+kind if kind in ('급행','직통','특급') else '')
                patterns[label,date,tuple(p[0] for p in pts)].add(tuple((a,b) for _,a,b in pts))
            pts.clear()
        late=0
        for j,(n,a,b) in enumerate(data):
            if j==0 and a==0:a=None
            if j==len(data)-1 and b==0:b=None
            if a is None:a=b
            if b is None:b=a
            if a is None:continue
            if a==b==0 and j not in (0,len(data)-1) and not (pts and pts[-1][2]>82800):continue
            # Korail encodes a train passing a station with equal in/out times.
            if single and a==b and 0<j<len(data)-1:continue
            idx=locate(l,n)
            if idx is None:
                missing[l].add(n)
                finish();continue
            a+=late;b+=late
            if pts and pts[-1][2]>82800 and a<14400:a+=86400;b+=86400;late=86400
            if a>82800 and b<14400:b+=86400;late=86400
            # Skip a corrupt intermediate clock only when its two neighbours agree.
            if pts and j+1<len(data) and not late and a<pts[-1][2]:
                following=data[j+1][1] or data[j+1][2]
                if following and 0<following-pts[-1][2]<=600:continue
            if b<a or b-a>1800:finish();continue
            if pts:
                prev,_,t=pts[-1]
                km=math.dist(stops[idx][1:3],stops[prev][1:3])*.001
                if a<t or a-t>3600 or km>2+(a-t)*.055 or prev==idx:finish()
            pts.append((idx,a,b))
        finish()
    for k,v in missing.items():print(k,'unmatched',','.join(sorted(v))[:150])
    print('Rail',collections.Counter({l:sum(len(s) for (name,_,_),s in patterns.items() if name==l) for l,_,_ in patterns}))
    return patterns

def build(tt,ss,version):
    net=read('network')
    groups=compile_rail(net,tt,ss)
    raw=bytearray()
    def put(n):
        assert n>=0
        while n>=128:
            raw.append(128+n%128);n>>=7
        raw.append(n)
    routes=net['routes']=[r for r in net['routes'] if r[1]!=1]
    runs=0
    for (label,date,ids),items in sorted(groups.items()):
        routes.append([label,1,ids,len(items),'rail',len(raw),date])
        for times in sorted(items):
            prev=times[0][0]
            put(prev)
            for i,(a,b) in enumerate(times):
                put(a-prev);put((b-a)*4+(2 if i==0 else 1 if i==len(ids)-1 else 0))
                prev=b
            runs+=1
    if runs<6500 or runs<net.get('railCount',0)*.93 or not any('병점역'==net['stops'][s][0] for r in routes if r[1]==1 for s in r[2]):
        raise ValueError('Incomplete rail snapshot')
    raw=gzip.compress(raw,compresslevel=6,mtime=0)
    part='rail-'+hashlib.sha256(raw).hexdigest()[:12]
    (DATA/'departures'/(part+'.js')).write_text("initClocks('rail','"+base64.b64encode(raw).decode()+"');\n",encoding='utf8')
    net['parts']['rail']=part
    net.update(railVersion=version,railCount=runs,served=len({s for r in routes for s in r[2]}),trips=sum(r[3] for r in routes),period='철도 노선별 기준일 · 버스 2023')
    write('network','initNetwork',net)
    print('weekday trips',runs,len(groups),'patterns',len(raw),'bytes')

def load(train,stations):
    import openpyxl
    def values(raw):
        book=openpyxl.load_workbook(io.BytesIO(raw),read_only=True,data_only=True)
        yield from book.active.iter_rows(min_row=2,values_only=True)
        book.close()
    version=hashlib.sha256(train+stations).hexdigest()
    if read('network').get('railVersion')==version:return
    tt=[[v.isoformat() if hasattr(v,'isoformat') else str(v or '').strip() for v in r[:10]+r[12:13]] for r in values(train)]
    build(tt,list(values(stations)),version)
if __name__=='__main__':
    if sys.argv[1]=='--update':
        import datetime as dt
        folder=Path('.public-inputs')/'kric'
        folder.mkdir(parents=True,exist_ok=True)
        stamp=folder/'stamp'
        month=(dt.datetime.now(dt.timezone.utc)+dt.timedelta(hours=9)).strftime('%Y-%m')
        if stamp.exists() and stamp.read_text()==month:
            raw=(folder/'trains.xlsx').read_bytes()
            loc=(folder/'stations.xlsx').read_bytes()
            if read('network').get('railVersion')!=hashlib.sha256(raw+loc).hexdigest():load(raw,loc)
            sys.exit(0)
        def fetch(k):
            with urllib.request.urlopen('https://data.kric.go.kr/rips/dataset/download.file?type=filedata&id='+k+'&operation=1',timeout=35) as f:
                return f.read(40000000)
        raw,loc=fetch('900'),fetch('32')
        load(raw,loc)
        (folder/'trains.xlsx').write_bytes(raw)
        (folder/'stations.xlsx').write_bytes(loc)
        stamp.write_text(month)
    else:load(*[Path(p).read_bytes() for p in sys.argv[1:]])
