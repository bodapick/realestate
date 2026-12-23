"""Compile ApplyHome public files 15101046 / 15101047. Never equate net pyeong with gross."""
from collections import defaultdict
from statistics import median
from pathlib import Path
import csv,json,re,sys,gzip
from supply_rescue import iso
from current import read,clean

# Unit schedules checked separately for buildings older than the archive.
# https://docs.aptgin.com/home/popup/pp_danji/apt/am10735em0 and am51633em8487
KNOWN={'41590-47':[[51.86,66.909],[59.56,76.843],[59.57,76.856]],
       '41590-2063':[[59.89,79.918],[75.94,100.008],[75.99,100.109],[84.98,110.689],
                     [84.96,111.485],[84.97,111.827],[105.99,136.85],[134.66,178.122]]}
def source(path):
    with open(path,encoding='cp949',newline='') as f:yield from csv.DictReader(f)

SEED=Path(__file__).resolve().parent/'baseline'/'unit-plans.json.gz'
SITE=Path(__file__).resolve().parents[1]/'site'/'unit-data.js'
CACHE=Path('.public-inputs/unit-plans-v1.json')
# The OPT notice schema has no SUPLY_AR. Keep those notices in sources.homes
# but do not request them on a floor-plan-only refresh.
GROUPS=('APT','Remndr','PblPvtRent')

# A renamed building needs independent evidence from actual transactions.
# Use integer units of 0.0001 m². Do not match on rounded pyeong or a whole band.
def unit_key(size):
    return round(float(size)*10000)

def observed(db):
    areas=defaultdict(set)
    for i,t,b,day,size,*_ in read('rolling')['rank']:
        if b>=0:areas[db['names'][i][2]].add(unit_key(size))
    return areas

def shortened(name):
    return re.sub(r'(아파트|apt)$','',clean(name))

def location(db,a):
    prov,place=db['places'][a[0]][:2]
    if prov=='전남광주':
        prov='광주' if place.endswith('구') else '전남'
    aliases={'충남':'충청남도','충북':'충청북도','경남':'경상남도','경북':'경상북도',
             '전북':'전라북도','전남':'전라남도'}
    return (prov,aliases.get(prov,prov)),place.split()[0]

def link(db,h,sizes,by_town,areas):
    address=h.get('HSSPLY_ADRES') or ''
    when=iso(h.get('RCRIT_PBLANC_DE'))
    raw=h.get('HOUSE_NM') or ''
    title=clean(raw.split('(')[0])
    if not when or len(title)<5:return None
    phase=re.findall(r'(\d+)\s*(?:차|단지)',raw)
    town_tokens=re.findall(r'[가-힣0-9]+(?:동|리|가|읍|면)(?=\s|[0-9,)]|$)',address)
    matches=[]
    # Recover addresses lacking a space before a lot or a subdistrict number.
    town_tokens+=re.findall(r'([가-힣]+동)\d+동',address)
    for token in set(town_tokens):
        for a in by_town.get(token,()):
            if not a[6] or abs(int(when[:4])-a[6])>5:continue
            provinces,city=location(db,a)
            if a[4] not in address or (city!='세종시' and city not in address):continue
            province=any(part.strip().startswith(provinces) for part in address.split('('))
            if not province and not (city.endswith('시') and address.startswith(city+' ') and
                                     title==clean(a[3]) and sizes & areas.get(a[2],set())):continue
            numbers=re.findall(r'(\d+)\s*(?:차|단지)',a[3])
            if phase and numbers and phase!=numbers:continue
            if title==clean(a[3]):
                matches.append(a[2])
                continue
            # Project names sometimes add a city or drop "아파트". Require
            # the same phase, a precise area and an unambiguous address.
            shared={v for v in sizes & areas.get(a[2],set()) if v%10000}
            if not shared:continue
            one,two=shortened(title),shortened(a[3])
            if re.findall(r'\d+',one)!=re.findall(r'\d+',two):continue
            same_name=(min(len(one),len(two))>=5 and (one in two or two in one))
            lot=bool(a[5] and re.search(re.escape(a[4])+r'\s+'+re.escape(str(a[5]))+r'(?![\d-])',address))
            overlap=any(one[j:j+4] in two for j in range(len(one)-3)) if len(shared)>=2 else False
            if same_name or (len(shared)>=2 and (lot or overlap)):
                matches.append(a[2])
    return matches[0] if len(matches)==1 else None

def build(db, batches,areas=None):
    by_town=defaultdict(list)
    for a in db['names']:
        if a[4]:by_town[a[4].split()[-1]].append(a)
    if areas is None:areas={}
    values=defaultdict(set)
    groups=defaultdict(list)
    summary={}
    for group,(homes,plans) in batches.items():
        homes={(str(r['HOUSE_MANAGE_NO']),str(r['PBLANC_NO'])):r for r in homes}
        models=defaultdict(set)
        seen=set();dates=set();matched=set()
        for row in plans:
            key=(str(row.get('HOUSE_MANAGE_NO')),str(row.get('PBLANC_NO')))
            if key not in homes:continue
            net='EXCLUSE_AR' if group=='PblPvtRent' else 'HOUSE_TY'
            label=str(row.get(net) or '').strip()
            if group=='PblPvtRent' and not re.fullmatch(r'\d+(?:\.\d+)?',label):continue
            m=re.match(r'^(\d+(?:\.\d+)?)[a-zA-Z0-9]*$',label)
            if not m:continue
            try:n,g=float(m[1]),float(row.get('SUPLY_AR') or 0)
            except (TypeError,ValueError):continue
            if not 10<=n<=300 or not 1.05<g/n<1.85:continue
            ident=(key,label,g)
            if ident in seen:continue
            seen.add(ident)
            dates.add(iso(homes[key].get('RCRIT_PBLANC_DE')))
            # Avoid double weighting the regular project in follow-up notices.
            if group=='APT':groups[int(n)//5].append(g/n)
            models[key].add((n,g))
        for key,rows in models.items():
            code=link(db,homes[key],{unit_key(n) for n,g in rows},by_town,areas)
            if code:
                if group=='PblPvtRent':
                    # Cross-check apartment identity against an observed net
                    # area. Never use contract area (CNTRCT_AR) as supply.
                    rows={(n,g) for n,g in rows if unit_key(n) in areas.get(code,set())}
                if rows:
                    values[code].update(rows)
                    matched.add(code)
        if seen:summary[group]=[len(seen),max(dates),len(matched)]
    ratio={k:round(median(v),4) for k,v in sorted(groups.items()) if len(v)>=30}
    specific={k:sorted(v) for k,v in values.items()}
    specific.update(KNOWN)
    return [ratio,specific,summary]

def publish(data,path=SITE):
    blob=json.dumps(data,separators=(',',':'),sort_keys=True,allow_nan=False)
    path.write_text('const [unitRatios,unitPlans,unitSources]='+blob+';\n','utf8')
    print('ApplyHome unit plans',len(data[1]),'complexes',data[2],flush=True)

def sufficient(group,data,prior):
    if group=='APT' and len(data[0])<15:return False
    n,day,matched=data[2].get(group,(0,'',0))
    if not n or not day or not matched:return False
    if not prior:return True
    count,date,links=prior[2][group]
    return n>=count*.99 and day>=date and matched>=links*.95

def combine(groups):
    values=defaultdict(set);summary={}
    for _,specific,source in groups.values():
        summary.update(source)
        for code,pairs in specific.items():
            values[code].update(tuple(pair) for pair in pairs)
    plans={k:sorted(v) for k,v in values.items()}
    plans.update(KNOWN)
    return [groups['APT'][0],plans,summary]

def sync(batches,cache=CACHE,path=SITE):
    # Check each source separately: an empty optional stream cannot block APT.
    groups=json.loads(gzip.decompress(SEED.read_bytes()))
    try:
        saved=json.loads(cache.read_text('utf8'))
        for group in GROUPS:
            if group in saved and sufficient(group,saved[group],groups.get(group)):
                groups[group]=saved[group]
    except (OSError,ValueError,IndexError,KeyError,AttributeError,TypeError):pass
    db=read('catalog')
    areas=observed(db) if db.get('names') else {}
    for group in GROUPS:
        try:
            if group not in batches:raise ValueError('unavailable')
            result=build(db,{group:batches[group]},areas)
            print('Validated unit rows, latest notice and links',group,result[2].get(group),flush=True)
            if not sufficient(group,result,groups.get(group)):
                raise ValueError('incomplete')
            groups[group]=result
        except (ValueError,TypeError,KeyError,AttributeError,IndexError):
            print('Retaining prior unit plans or skipping unavailable group',group,flush=True)
    cache.parent.mkdir(parents=True,exist_ok=True)
    cache.write_text(json.dumps(groups,separators=(',',':'),allow_nan=False),'utf8')
    publish(combine(groups),path)

def archive(homes,plans):
    def fields(row):
        return dict(HOUSE_MANAGE_NO=row['주택관리번호'],PBLANC_NO=row['공고번호'])
    return ([dict(fields(h),HOUSE_NM=h['주택명'],HSSPLY_ADRES=h['공급위치'],RCRIT_PBLANC_DE=h['모집공고일']) for h in source(homes)],
            [dict(fields(p),HOUSE_TY=p.get('주택형') or p.get('모델타입'),SUPLY_AR=p.get('주택공급면적') or p.get('공급면적(제곱미터)')) for p in source(plans)])

if __name__=='__main__':
    if len(sys.argv)!=5:raise SystemExit('Expected CSV 15101046 15101047 15128105 15128172')
    db=read('catalog')
    sources={'APT':archive(*sys.argv[1:3]),'Remndr':archive(*sys.argv[3:5])}
    areas=observed(db)
    groups={k:build(db,{k:value},areas) for k,value in sources.items()}
    SEED.write_bytes(gzip.compress(json.dumps(groups,separators=(',',':')).encode(),mtime=0))
    publish(combine(groups))
