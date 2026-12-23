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
GROUPS=('APT','Remndr','OPT')

def build(db, batches):
    names=defaultdict(list)
    for a in db['names']:
        names[clean(a[3])].append(a)
    values=defaultdict(set)
    groups=defaultdict(list)
    summary={}
    for group,(homes,plans) in batches.items():
        homes={(str(r['HOUSE_MANAGE_NO']),str(r['PBLANC_NO'])):r for r in homes}
        codes={}
        for key,h in homes.items():
            title=clean(h['HOUSE_NM'].split('(')[0])
            when=iso(h.get('RCRIT_PBLANC_DE'))
            if len(title)<5 or not when:continue
            candidates=[]
            address=h.get('HSSPLY_ADRES') or ''
            for a in names[title]:
                city=db['places'][a[0]][1].split()[0]
                if city in address and a[4] and a[4] in address and a[6] and abs(int(when[:4])-a[6])<=5:
                    candidates.append(a[2])
            if len(candidates)==1:codes[key]=candidates[0]
        seen=set();dates=set();matched=set()
        for row in plans:
            key=(str(row.get('HOUSE_MANAGE_NO')),str(row.get('PBLANC_NO')))
            if key not in homes:continue
            label=str(row.get('HOUSE_TY') or '').strip()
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
            code=codes.get(key)
            if code:
                values[code].add((n,g))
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
    for group in GROUPS:
        try:
            if group not in batches:raise ValueError('unavailable')
            result=build(db,{group:batches[group]})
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
    groups={k:build(db,{k:value}) for k,value in sources.items()}
    SEED.write_bytes(gzip.compress(json.dumps(groups,separators=(',',':')).encode(),mtime=0))
    publish(combine(groups))
