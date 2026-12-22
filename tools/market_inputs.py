"""Dated, credential-free BOK and MOLIT releases. Downloads run in CI only."""
import csv
import io
import json
import re
import datetime as dt
from pathlib import Path
from collections import defaultdict
from tempfile import TemporaryDirectory
import portal_files as portal

ROOT=Path(__file__).resolve().parent
BOK='https://www.bok.or.kr/portal/singl/baseRate/list.do?dataSeCd=01&menuNo=200643'
BASE=ROOT/'baseline'/'macro.json'
CACHE=ROOT.parent/'.public-inputs'/'macro.json'

def rates(html):
    pattern=r'<td[^>]*>\s*(20\d{2})\s*</td>\s*<td[^>]*>\s*(\d{1,2})월\s*(\d{1,2})일\s*</td>\s*<td[^>]*>\s*([\d.]+)\s*</td>'
    result=sorted([dt.date(int(y),int(m),int(d)).isoformat(),float(v)] for y,m,d,v in re.findall(pattern,html) if int(y)>=2020)
    if len(result)<15 or len({r[0] for r in result})!=len(result) or any(not 0<=r[1]<=25 for r in result):
        raise ValueError('BOK table incomplete')
    return result

def projects(content):
    try: text=content.decode('utf-8-sig')
    except UnicodeDecodeError:text=content.decode('cp949')
    data=csv.DictReader(io.StringIO(text))
    clean=lambda x:re.sub(r'^\s*\d+\)\s*','',x).strip()
    rows=[]
    for r in data:
        row=[clean(r[k]) for k in ['시도','시군구','구역명칭','현 사업추진단계','사업유형']]
        value=r['공급 예정 세대수'].replace(',','').strip()
        if not all(row):raise ValueError('Missing MOLIT fields')
        rows.append(row+[int(value) if value.isdigit() and int(value)>0 else None])
    if len(rows)<1200 or len({r[0] for r in rows})<17:raise ValueError('MOLIT scope incomplete')
    return rows

def refresh():
    current=json.loads(BASE.read_text('utf8'))
    today=dt.datetime.now(dt.timezone(dt.timedelta(hours=9))).date()
    if CACHE.exists():
        try:
            saved=json.loads(CACHE.read_text('utf8'))
            if (current['rates'][-1][0]<=saved['rates'][-1][0]<=saved['checked']<=today.isoformat()
                    and len(saved['rates'])>=len(current['rates']) and saved['rates']==sorted(saved['rates'])
                    and all(dt.date.fromisoformat(day) and 0<=value<=25 for day,value in saved['rates'])):
                current.update(rates=saved['rates'],checked=saved['checked'])
            if (current['asof']<=saved['asof']<=saved['survey']<=today.isoformat()
                    and dt.date.fromisoformat(saved['survey']) and len(saved['rows'])>=1200
                    and all(len(row)==6 for row in saved['rows'])):
                current.update(asof=saved['asof'],rows=saved['rows'],survey=saved['survey'])
        except (KeyError,ValueError,TypeError,IndexError,OSError):pass
    try:
        new=rates(portal.get(BOK).decode('utf8'))
        if new[-1][0]<current['rates'][-1][0] or new[-1][0]>today.isoformat() or len(new)<len(current['rates']):
            raise ValueError('Invalid rate chronology')
        current.update(rates=new,checked=today.isoformat())
    except Exception as exc:print('::warning::Keeping BOK snapshot',type(exc).__name__)
    if (today-dt.date.fromisoformat(current['survey'])).days>=7:
        try:
            item=portal.latest(portal.RENEWAL)
            if not current['asof']<=item.day<=today.isoformat():
                raise ValueError('Invalid project release date')
            if current['asof']<item.day<=today.isoformat():
                with TemporaryDirectory() as temp:
                    path=Path(temp)/'projects.csv'
                    portal.download(item,path)
                    current.update(rows=projects(path.read_bytes()),asof=item.day)
            current['survey']=today.isoformat()
        except Exception as exc:print('::warning::Keeping renewal snapshot',type(exc).__name__)
    CACHE.parent.mkdir(exist_ok=True)
    temp=CACHE.with_suffix('.tmp')
    temp.write_text(json.dumps(current,ensure_ascii=False,separators=(',',':')),'utf8')
    temp.replace(CACHE)
    return current

def zone(prov,city):
    name={'충청남도':'충남','충청북도':'충북','경상남도':'경남','경상북도':'경북','전라남도':'전남광주',
          '광주광역시':'전남광주','전남광주':'전남광주','전남':'전남광주','광주':'전남광주'}.get(prov,prov[:2])
    city=re.sub(r'시(?=\s*.+구$)','',city.replace(' ',''))
    if name=='세종':city='세종시'
    return name,city

def norm(s):
    return re.sub(r'[^가-힣a-z0-9]','',re.sub(r'(?:아파트)?(?:주택)?재건축(?:정비사업|정비구역|사업)?$|아파트$','',s.lower()))

def district_projects(d,source):
    # This source has no parcel identifiers. Never assert a legal match.
    areas={zone(*r[:2]):code for code,r in d['places'].items()}
    groups=defaultdict(list)
    archived=defaultdict(list)
    for p,city,name,stage,typ,units in source['rows']:
        c=areas.get(zone(p,city))
        if c:groups[c].append([name,stage,typ,units])
        else:archived[zone(p,city)[0]].append([city+' · '+name,stage,typ,units])
    other={code:archived[key[0]] for key,code in areas.items() if key[0] in archived}
    return groups,other

def project_links(apt_ids,rows):
    names=defaultdict(list)
    for i,a in apt_ids:
        for key in {norm(a[3]),norm(a[4]+a[3])}:
            if len(key)>=2:names[key].append(i)
    result=defaultdict(list)
    for n,r in enumerate(rows):
        key=norm(r[0])
        if '재건축' in r[2] and len(names[key])==1:result[str(names[key][0])].append(n)
    return dict(result)

def rate_at(series,ym):
    return next((v for date,v in reversed(series) if int(date[:7].replace('-',''))<=int(ym)),None)
