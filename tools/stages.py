"""Dated project milestones. Keep only public project names and event dates."""
import csv,datetime as dt,io,json,re
from collections import defaultdict
from pathlib import Path
import portal_files as portal
from market_inputs import BASE,CACHE,norm

FILE=BASE.with_name('stages.json')
CACHED=CACHE.with_name('gg-history.json')
BOARD='https://www.gg.go.kr/opendata/openDataBoard.do?boardIdx=wXB'
GG='https://www.gg.go.kr/opendata/openDataContent.do?decodeIdx=5318&gg_content_idx='
JB='https://www.data.go.kr/data/15142017/fileData.do'
SEOUL='https://cleanup.seoul.go.kr/cafe/mainIndx/cleanup-prtnelapse/vscr.do?'
# Reviewed public links. Do not infer an approval from an application date.
SELECTED=[
    ('은마아파트','11680-100002017','680100002017E89'),
    ('도곡우성아파트','11680-900001155','680900001155A44'),
    ('가락미륭아파트','11710-900000740','710900000740E38'),
    ('남성아파트','11560-900000009','560900000009Q09'),
    ('유원제일2차아파트','11560-900000623','560900000623s87'),
    ('보광아파트','11530-900000630','530900000630b81'),
    ('목화아파트','11560-100003001','560100003001p11')
]
def seoul(html):
    fields=['정비구역지정','조합설립추진위원회승인','조합설립인가','사업시행인가','관리처분인가']
    events=[]
    for s in html.split('class="foldings-li ')[1:]:
        txt=' '.join(re.sub('<[^>]*>',' ',s).split())
        for k,label in enumerate(fields):
            if label not in txt[:42]:continue
            pattern=[r'구역지정\(변경\)고시[^]]*',r'\(변경\)승인',r'\(변경\)인가'][min(2,k)]
            hit=re.search(r'(\d{4}- \d\d- \d\d) \['+pattern+r'\]',txt)
            if hit:events.append([hit[1].replace(' ',''),k])
    return sorted(events)

def gyeonggi(raw,asof,url):
    from openpyxl import load_workbook
    wb=load_workbook(io.BytesIO(raw),read_only=True,data_only=True)
    sheet=list(wb['일반정비구역'].values)
    wb.close()
    headers=[re.sub(r'\s','',str(x)) for x in sheet[1]]
    if headers[1]!='시군' or headers[4]!='정비구역명':raise ValueError('Unknown columns')
    fields=[headers.index(key) for key in ['정비구역지정','추진위승인(최초)','조합설립인가(최초)','사업시행인가(최초)','관리처분인가(최초)','착공일','준공일']]
    rows=[]
    for r in sheet[5:]:
        if r[3]!='재건축' or not r[4] or not r[1]:continue
        dates=sorted([r[j].date().isoformat(),i] for i,j in enumerate(fields)
                     if isinstance(r[j],dt.datetime) and '1970-01-01'<=r[j].date().isoformat()<=asof)
        if dates:rows.append([r[1],str(r[4]).strip(),dates])
    if len(rows)<100:raise ValueError('Incomplete release')
    return dict(rows=rows,url=url,asof=asof)

def seed(gg,jb,seoul_dir):
    rows=[]
    for r in list(csv.reader(io.StringIO(jb.decode('cp949'))))[1:]:
        if not r:continue
        dates=sorted([v,k] for k,v in enumerate(r[7:14]) if re.fullmatch(r'\d{4}-\d\d-\d\d',v) and v<='2025-01-31')
        if dates:rows.append([r[2]+'시',r[3],dates])
    city={}
    for n,(name,key,cafe) in enumerate(SELECTED):
        city[key]=[name,seoul((seoul_dir/f't{n}.html').read_text('utf8')),SEOUL+'bsnsPk='+key+'&cafeId='+cafe]
    data={'gg':gyeonggi(gg,'2026-09-30',GG+'11882'),'jb':dict(rows=rows,url=JB,asof='2025-01-31'),'seoul':city}
    data['gg']['checked']='2026-12-22'
    FILE.write_text(json.dumps(data,ensure_ascii=False,indent=1)+'\n','utf8')

def update_gg(data):
    today=dt.datetime.now(dt.timezone(dt.timedelta(hours=9))).date()
    try:
        if CACHED.exists():
            prev=json.loads(CACHED.read_text('utf8'))
            if data['asof']<=prev['asof']<=today.isoformat() and len(prev['rows'])>=100 and prev['url'].startswith(GG):
                data=prev
        if (today-dt.date.fromisoformat(data['checked'])).days<7:return data
        board=portal.get(BOARD).decode('utf8')
        notices=re.findall(r"selectBoardContent\('(\d+)','5318'\)[^<]*</?[^>]+>.*?경기도 정비사업 추진 현황\((\d{4})년 (\d)분기\)",board,re.S)
        if not notices:raise ValueError('Quarter missing')
        release,key=max((year+['-03-31','-06-30','-09-30','-12-31'][int(q)-1],key) for key,year,q in notices)
        if data['asof']<release<=today.isoformat():
            url=GG+key
            detail=portal.get(url).decode('utf8')
            path=re.search(r'href="(/cmmn/download.do[?]idx=\d+)"[^>]*class="filename"',detail)[1]
            data=gyeonggi(portal.get('https://www.gg.go.kr'+path,referer=url,limit=10_000_000),release,url)
        data['checked']=today.isoformat()
        CACHED.parent.mkdir(exist_ok=True)
        CACHED.write_text(json.dumps(data,ensure_ascii=False),'utf8')
    except Exception as exc:print('::warning::Using existing provincial history',type(exc).__name__)
    return data

def group(d,districts,online=False):
    data=json.loads(FILE.read_text('utf8'))
    if online:data['gg']=update_gg(data['gg'])
    extras=json.loads(FILE.with_name('additional-stages.json').read_text('utf8'))
    groups={}
    for code,(p,name,*_) in d['places'].items():
        city=name.split()[0]
        rows=[]
        if p in ('경기','전북'):
            source=data['gg' if p=='경기' else 'jb']
            rows=[[title,events,source['url'],source['asof']] for place,title,events in source['rows'] if place==city]
        if p=='서울':
            city=name
            rows=[[title,events,url,'2026-12-22'] for key,(title,events,url) in data['seoul'].items() if key.startswith(code+'-') and events]
        if p in extras:
            source=extras[p]
            rows=[[title,events,source['url'],source['asof']] for place,title,events in source['rows'] if place==name]
        if not rows:continue
        groups[code]=dict(city=city,rows=rows,links={})
    # Only unambiguous names across an entire source city. These remain candidates.
    bycity=defaultdict(lambda:defaultdict(list))
    for code,g in groups.items():
        for i,a in districts[code]:
            bycity[d['places'][code][0],g['city']][norm(a[3])].append((code,i))
    for code,g in groups.items():
        for j,(name,*_) in enumerate(g['rows']):
            names={norm(t) for t in [name,*re.findall(r'\(([^()]+)\)',name)]}
            matches={v for k in names if len(k)>=2 for v in bycity[d['places'][code][0],g['city']].get(k,[])}
            if len(matches)==1:
                home,i=matches.pop()
                if home==code:g['links'].setdefault(str(i),[]).append(j)
    return groups
