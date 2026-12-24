"""Join apartment floor areas to unique ordinary lots. Preserve multiple plans.
The public registry records wall, hall, elevator, parking and amenity areas
separately. The sum of all shared areas would be the wrong quantity.
"""
import gzip,json,re,sys
from pathlib import Path
from collections import defaultdict,Counter
from functools import lru_cache
from decimal import Decimal
from current import read,clean
from unit_index import unit_key

BASE=Path(__file__).parent/'baseline'/'ledger.json.gz'
# Positive list only. A mixed use or an unclassified main-building common
# component invalidates the unit, unless it clearly belongs outside supply.
MAIN=re.compile(r'(?:주거공용(?:면적|부분)?|공용면적|공용부분|공유부분|공동|주거|공용|공유|부분|면적|아파트|주동|주택|각층|지상|내부|외부|세대|층별|실내|공동주택|공통|기타|등|및|전용|벽체|내벽|외벽|벽|공벽|계단실|계단|전실|계단참|엘리베이터|엘레베이터|승강기|승강로|승강장|엘리베이타|엘레베이타|엘리베이트|에레베타|엘리베타|에레베이터|코아부공용|ev|elevator|elev|홀|hall|호올|복도|통로|현관|출입구|로비|방풍실|실|코아|코어|비상용|피난|비상|승용|장애인용|공동현관|공용현관|일층|1층|1f|ps|pd|ad|eps|tps|설비공간|파이프샤프트|공용부|공용벽)+')
ACCESS=re.compile('계단|복도|승강|[엘에][리레]베|ev|elev|홀|hall|현관|주거공용|로비|코어|코아')
EXCLUDE=re.compile('mdf|통신실|엠디에프실|가스정압|수위실|주차|주민|지하|경비|관리|발전|기계|전기|펌프|체육|운동|근린|상가|저수|창고|기전|놀이터|안내|어린이|보육|경로|노인|독서|주민|쓰레기|분리|재활용|커뮤니티|복리|시설|휘트니스|공중|대피소|대피호|방재|문고|도서|자전거|골프|공동구|복지|오물|센타|센터|종교|독립|정화조|보안|화장실|옥탑|우편물|공용부대|기타공용')
@lru_cache(maxsize=60000)
def category(floor,side,label):
    key=clean(label)
    if floor=='10' or key in ('지하계단실','지하층계단실','지하계단','감시제어반실','중앙공급실','정압실','기계전기실'):return 0
    # Only standalone, unambiguous labels. A mixed line must still
    # pass the checks below. Never infer circulation from a wall alone.
    if key in ('아파트지하계단실','아파트지하층계단실','지하층복도','지하복도'):return 0
    # Only standalone non-residential rooms. A combined label such as
    # '계단실·열교환실' must not turn into residential circulation.
    if key in ('가스저장실','가스저장소','열교환실','부녀자회의실','입주자회의실','보일러실',
               '입주자대표회의실','공동보일러실'):return 0
    if side=='0' and floor in ('20','40',''):
        # Historic elevator spellings in the ledger. Require an explicit
        # reference to stairs, a corridor or a landing for the abbreviation.
        if key in ('계단el','계단실el','복도el','계단복도el','계단엘리베이타','계단복도에레베이타',
                   '계단에레베이타','계단실에레베이타','복도에레베이타','계단실복도에레베이타'):return 2
        if key=='피난안전구역':return 0
        if key in ('epsav실','외벽체'):return 1
    if side=='1' and key in ('외부계단','옥외계단','옥외계단실','옥외승강기','옥외계단승강기홀'):return 0
    access=ACCESS.search(key)
    if EXCLUDE.search(key):
        return -1 if access and side=='0' else 0
    if side!='0':return -1 if access else 0
    if floor not in ('','20','40') or not key or not MAIN.fullmatch(key):return -1
    return 2 if access else 1

def derive(net,parts):
    common=0
    access=False
    if len(parts)%4:return
    for j in range(0,len(parts),4):
        floor,side,label,size=parts[j:j+4]
        kind=category(floor,side,label)
        if kind<0:return
        if kind:
            area=int(Decimal(size)*10000)
            if area<=0:return
            common+=area
            access|=kind==2
    if access and .08*net<=common<=.72*net:
        return net+common

def addresses(db):
    lots=defaultdict(list)
    for a in db['names']:
        if not a[4] or not re.fullmatch(r'\d+(?:-\d+)?',str(a[5])):continue
        for code in {a[0],a[2].split('-')[0]}:
            lots[code,a[4].split()[-1],str(a[5])].append(a)
    return lots

def resolve_lot(lots,address,name,code,main,sub):
    if not main.isdigit() or not sub.isdigit() or not int(main):return
    lot=str(int(main))+('-'+str(int(sub)) if int(sub) else '')
    parts=address.split()
    if len(parts)<3 or parts[-1].removesuffix('번지')!=lot:return
    candidates=[a for a in lots.get((code,parts[-2],lot),()) if address.endswith(' '+a[4]+' '+parts[-1])]
    if len(candidates)>1:
        exact=[a for a in candidates if clean(a[3])==clean(name)]
        if len(exact)==1:return (exact[0][2],)
        # A registry can combine several numbered sections under one name.
        # Reject unrelated names, even on an identical parcel.
        root=clean(name).removesuffix('아파트')
        if len(root)<3 or not all(re.fullmatch(re.escape(root)+r'(?:아파트)?[0-9]+(?:단지|차|동|고층|저층)?',clean(a[3])) for a in candidates):
            return
    if candidates:return tuple(sorted(a[2] for a in candidates))

def match(lots,address,name,code,main,sub):
    ids=resolve_lot(lots,address,name,code,main,sub)
    if ids and len(ids)==1:return ids[0]

def range_supported(size,values,total):
    observed=sorted(g for g in values if g)
    if len(observed)<2:return False
    low,high=observed[0],observed[-1]
    if 10*(high-low)>size:return False
    # Preserve the full interval up to 1 m² when all units resolve and
    # there are two independent observations per end, or just two values
    # with a single 95% consensus in a group of at least twenty units.
    if high-low<=10000 and not values.get(None):
        if min(values[low],values[high])>=2 and total>=10:return True
        if len(observed)==2 and total>=20 and max(values.values())>=.95*total:return True
    # Keep the stricter bounds for incomplete or more varied groups.
    if high-low<=5000 and total>=20 and max(values[g] for g in observed)>=.95*total:
        return True
    return all(sum(values[g] for g in observed if abs(g-end)<=1000)>=5 for end in (low,high))

def compile_units(path,db):
    lots=addresses(db)
    resolve=lru_cache(maxsize=250000)(lambda *a:resolve_lot(lots,*a))
    count=defaultdict(Counter)
    combined=defaultdict(Counter)
    individual=set()
    flags=Counter()
    with gzip.open(path,'rt',encoding='utf8') as rows:
        for line in rows:
            n,address,name,code,dong,main,sub,area,*parts=line.rstrip('\n').split('|')
            size=unit_key(area)
            if not 100000<=size<=3000000:continue
            ids=resolve(address,name,code,main,sub)
            if not ids:continue
            gross=derive(size,parts)
            if len(ids)>1:
                combined[ids,size][gross]+=int(n)
            else:
                individual.add(ids[0])
                count[ids[0],size][gross]+=int(n)
    # Require a single exact result across the shared lot for this net
    # area, no unclassified rows, and no competing section-specific data.
    for (ids,size),values in combined.items():
        if len(values)==1 and None not in values and not individual.intersection(ids):
            for uid in ids:count[uid,size]=values
    out=defaultdict(list)
    for (uid,size),values in count.items():
        total=sum(values.values())
        observed=sorted(g for g in values if g)
        good=total-values[None]
        if good<5 or good<.95*total:
            flags['sparse']+=1
            continue
        low,high=observed[0],observed[-1]
        if low==high:
            out[uid].append([size/10000,low/10000,good])
            continue
        # Show both observed endpoints. Do not select one layout.
        if range_supported(size,values,total):
            out[uid].append([size/10000,low/10000,good,high/10000])
            flags['ranges']+=1
        else:
            flags['inconsistent']+=1
    print('Ledger',len(count),'candidates',len(out),'buildings',sum(map(len,out.values())),flags,flush=True)
    return {k:sorted(v) for k,v in out.items()}

def audit(units,plans):
    errors=[]
    for uid,items in units.items():
        for net,gross,n,*high in items:
            refs=[g for area,g in plans.get(uid,[]) if unit_key(net)==unit_key(area)]
            if refs:
                worst=max((min(abs(g-x) for g in refs),x) for x in [gross,*high])
                errors.append((worst[0],uid,net,worst[1],refs,n))
    print('Overlapping plans',len(errors),'within 0.1 / 1 sqm, same pyeong',
          sum(e<=.1 for e,*_ in errors),sum(e<=1 for e,*_ in errors),
          sum(any(round(g*.3025)==round(r*.3025) for r in refs) for _,_,_,g,refs,_ in errors))
    return sorted(errors,reverse=True)

CACHE=Path('.ledger-cache/registry.gz')

def validate(period,units,plans):
    if not re.fullmatch(r'20[0-9]{2}(?:0[1-9]|1[0-2])',period) or len(units)<5000:
        raise ValueError('Incomplete ledger')
    for uid,rows in units.items():
        if not rows or len({unit_key(r[0]) for r in rows})!=len(rows):
            raise ValueError('Ambiguous ledger')
        for net,gross,n,*high in rows:
            if high and (len(high)!=1 or not gross<high[0]<=min(gross+.1*net+.00001,1.721*net)):
                raise ValueError('Invalid supply range')
            if not (10<=net<=300 and 1.079*net<=gross<=1.721*net and n>=5):
                raise ValueError('Invalid area')
    sample=audit(units,plans)
    if len(sample)<500 or sum(e<=1 for e,*_ in sample)<.90*len(sample):
        raise ValueError('Reference check failed')
    return period,units

def load_ledger(plans):
    period,units=validate(*json.loads(gzip.decompress(BASE.read_bytes())),plans)
    if CACHE.exists():
        try:
            newer,rows=json.loads(gzip.decompress(CACHE.read_bytes()))
            if newer>period and len(rows)>=len(units)*.9:
                period,units=validate(newer,rows,plans)
        except (ValueError,TypeError,AttributeError,IndexError,KeyError,EOFError,OSError) as e:
            print('Rejected ledger cache',type(e).__name__)
    print('Registry snapshot',period,len(units),'complexes',sum(map(len,units.values())),'areas')
    return period,units

def trusted(units,plans):
    # A large discrepancy can indicate a different convention or lot, even
    # for other net areas at the same complex. Keep only the plan there.
    suspect={uid for uid,rows in units.items() if uid in plans
             for net,gross,n,*high in rows
             if (refs:=[g for area,g in plans[uid] if unit_key(net)==unit_key(area)])
             and any(min(abs(g-x) for g in refs)>1 for x in [gross,*high])}
    print('Registry complexes withheld for disagreement',len(suspect))
    return {k:v for k,v in units.items() if k not in suspect}

def attach(packs,names,units):
    # Parallel columns stay out of the first viewport and ranking rows.
    lookup={(uid,unit_key(net)):([unit_key(gross),unit_key(high[0])] if high else unit_key(gross))
            for uid,items in units.items() for net,gross,n,*high in items}
    for k in ('fitSale','fitRent'):
        packs[k]['gross']=[lookup.get((names[r[0]][2],unit_key(r[2])),0) for r in packs[k]['rows']]

if __name__=='__main__':
    path,period,target=sys.argv[1:]
    data=compile_units(path,read('catalog'))
    ref=json.loads(Path('site/unit-data.js').read_text('utf8').split('=',1)[1].strip().rstrip(';'))[1]
    errors=audit(data,ref)
    print('Largest differences',errors[:5])
    Path(target).write_bytes(gzip.compress(json.dumps([period,data],separators=(',',':')).encode(),mtime=0))
