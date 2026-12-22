"""Join archived notices to local addresses and remember only the matched notice ids."""
from parcel import d,lookup,pos,directions,sources,lotkeys
from current import read,write
from collections import defaultdict
import re,statistics,math
def simple(n):return re.sub('[^0-9가-힣a-z]','',n.lower().replace('아파트',''))
def run():
    feed=read('linked')
    named=defaultdict(list)
    loc=defaultdict(list)
    for a in d['names']:
        if a[9]!=1:continue
        named[simple(a[3])].append(a)
        loc[a[0],a[4]].append(a[7:9])
    region_map={'서울':'서울','인천':'인천','경기':'경기','세종':'세종','강원':'강원','부산':'부산','경상남':'경남','경상북':'경북','충청남':'충남','충청북':'충북','전라남':'전남','전라북':'전북','제주':'제주','광주':'광주','대구':'대구','울산':'울산','대전':'대전'}
    # Public notices keep pre-reorganization district names (e.g. 2026 Incheon).
    old={'28125':['동구','중구'],'28155':['중구'],'28275':['서구'],'28290':['서구']}
    counties=defaultdict(list)
    for c,(s,t,*_) in d['places'].items():
        counties[sources(c)[0]].append((c,[t,t.split()[0],*old.get(c,[])]))
    coords={}
    # One newly assigned street address absent from the older road DB.
    # https://findby.co.kr/details/18494-415974852395-st-69820962a50871f495567f7c
    confirmed=[('화성시','동탄신리천로8길 46',37.173969,127.139061)]
    for key,row in feed['home']['rows'].items():
        nm,raw=row['head'][:2]
        address=raw.replace(',',' ').strip()
        region=next((v for k,v in region_map.items() if address.startswith(k)),address[:2])
        exact=next(([y,x] for city,road,y,x in confirmed if city in address and re.search(re.escape(road)+r'(?![0-9-])',address)),None)
        if exact:
            coords[key]=[raw,*exact,1]
            continue
        if address.startswith('전남광주통합특별시'):
            region='광주' if re.match(r'전남광주통합특별시\s*(?:북구|남구|동구|서구|광산구)',address) else '전남'
        if region not in counties:
            region=next((v for k,v in region_map.items() if re.search(r'\('+k,address)),region)
        text=simple(address)
        district=[c for c,names in counties[region] if any(simple(n) in text for n in names) or region=='세종']
        if len(district)>1:
            district.sort(key=lambda k:not any(name in address for code,name in loc if k==code))
        if not district:continue
        best=None
        for c in district:
            h1,heads=sources(c)
            v=[]
            for h in heads:
                for m in re.finditer(r'([가-힣0-9·.]+(?:로|길|동|읍|면|가))\s*(?:([가-힣]+리)\s*)?(\d+(?:-\d+)?)',address):
                    for sub in directions(m[1]+(' '+m[2] if m[2] else '')):
                        for num in lotkeys(m[3]):
                            v.extend(pos(r) for r in lookup(h+'_'+sub+'_'+num) if r.get('h1')==h1 and r.get('x') and r.get('y'))
            if v and all(math.dist(q,v[0])<.006 for q in v):
                best=v[0]+[1];break
            name=simple(nm.split('(')[0])
            exact=[a for a in named.get(name,[]) if a[0]==c and a[4] in address]
            if len(name)>=5 and len(exact)==1:best=exact[0][7:9]+[1];break
            for k in re.findall(r'[가-힣0-9]+(?:동|읍|면|가)(?:\s+[가-힣]+리)?',address):
                if (c,k) in loc:
                    sites=loc[c,k]
                    best=[round(statistics.median(values),6) for values in zip(*sites)]+[2]
                    break
        if best:coords[key]=[raw,*best]
    write('noticePoints','initNoticePoints',coords)
    print('Notice positions',len(coords),'matched',sum(a[-1]==1 for a in coords.values()))
if __name__=='__main__':run()
