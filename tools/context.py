"""Prepare geographic and regional facts with explicit missing observations."""
from current import read,write
from auxiliary import read as read_aux
import sys,csv,io,json,math,zipfile,re
from collections import defaultdict,Counter
from pathlib import Path
def run(file,folder):
    d=read('catalog');z=zipfile.ZipFile(file);root=z.namelist()[0]
    def src(path):return z.read(root+path).decode('utf-8-sig')
    def get(path):return json.loads(src(path))
    core=get('docs/data/core.json');mig=get('input/kosis/migration.json')
    parks=read_aux(folder/'parks.json.gz')
    unsoldDate,records=read_aux(folder/'unsold.json.gz')
    market={(p,c):v for p,c,v in records}
    # Nearest facility per category. Only use complex-level location estimates.
    grid=defaultdict(list)
    def add(k,name,y,x):
        try:y,x=float(y),float(x)
        except (ValueError,TypeError):return
        if 33<y<39 and 124<x<132:grid[int(y*25),int(x*20)].append((k,name,y,x))
    for name,y,x in core['TRANSIT']['stations']:add(0,name,y,x)
    for name,kind,y,x,*_ in get('docs/data/school.json'):
        if kind=='e':add(1,name,y,x)
    for name,y,x in parks:add(2,name,y,x)
    for row in csv.reader(io.StringIO(src('input/store/poi.csv'))):
        if row[0] in ['hp','cl','cv','mt']:add(3 if row[0] in ['hp','cl'] else 4,*row[1:4])
    def local(a):
        ly,lx=int(a[7]*25),int(a[8]*20)
        found=[None]*5;cos=math.cos(math.radians(a[7]))
        for dy in [-1,0,1]:
            for dx in [-1,0,1]:
                for k,n,y,x in grid.get((ly+dy,lx+dx),[]):
                    m=round(111200*math.hypot(y-a[7],(x-a[8])*cos))
                    if m>3000 or found[k] and found[k][0]<=m:continue
                    found[k]=[m,n,round(y,6),round(x,6)]
        return found
    nearby={i:local(a) for i,a in enumerate(d['names']) if a[9]==1}
    people=Counter()
    nps=max(name for name in z.namelist() if re.search('input/nps/nps_.*csv$',name))
    period=re.search(r'(\d{4}-\d\d)',nps)[1]
    for r in csv.DictReader(io.StringIO(z.read(nps).decode('utf-8-sig'))):
        code=r['고객법정동주소코드'][:5]
        people[code]+=int(r['가입자수'])
    supply=get('input/applyhome/supply.json');latest=max(max(t['m']) for t in mig.values() if t.get('m'))
    cutoff=int(d['months'][-1]);now=cutoff//100*12+cutoff%100
    parts=[r for r in supply['rows'] if r[2] and str(r[2]).isdigit() and 0<(int(r[2])//100*12+int(r[2])%100)-now<=36]
    plans=get('input/rail/rail_open.json')
    projects=[['철도',r['n'],r['st'],r['lines'],plans.get(r['n'],{}).get('open',''),plans.get(r['n'],{}).get('src','')] for r in core['RAIL']]
    points=[['택지',r['n'],r['lat'],r['lng'],r.get('stage') or '진행 단계 미확인',r['loc']] for r in core['TOWN'] if r.get('lat') and r.get('lng')]
    points+=[['철도',s[0],s[1],s[2],s[3],'계획·공사 역 위치 참고'] for s in core['RSTN']]
    for r in get('input/applyhome/apply.json')['rows']:
        if not r[3] or not r[4]:continue
        kind='산단' if '산업단지' in r[2] else '정비' if re.search('정비사업|재건축|재개발',r[2]) else '청약'
        points.append([kind,r[1],r[3],r[4],str(r[9])+' 공고 · '+str(r[8])+'세대',r[2]])
    for n,num,ind,_,dong,y,x,*_ in core['JOBS']:
        if y and x:points.append(['사업장',n,y,x,str(num)+'명 가입',dong+' · '+ind])
    # Avoid treating unmapped housing announcements as zero supply.
    def norm(s):return s.replace('특례시','시').replace('광역시','').replace('특별자치도','').replace('특별시','').replace('경기도','경기').replace('충청남도','충남').replace('충청북도','충북').replace('경상남도','경남').replace('경상북도','경북').replace('전라남도','전남').replace('전라북도','전북').replace(' ','')
    def matches(prov,city,address):
        if prov=='세종':return address.startswith('세종')
        return any(norm(address).startswith(p+city) for p in ([prov,'광주','전남','전남광주통합'] if prov=='전남광주' else [prov]))
    details={}
    for code,(p,n,*_) in d['places'].items():
        city=n.split()[0];citycode=code if n==city else code[:4]+'0'
        if city=='창원시':citycode='48120'
        ident=citycode if citycode in mig else code
        info=mig.get(ident,{});flows=info.get('m',{})
        flow=sum(v for k,v in sorted(flows.items())[-12:]) if len(flows)>=12 and max(flows)==latest and all(isinstance(v,(int,float)) for k,v in sorted(flows.items())[-12:]) else None
        localplans=[[m,int(h),addr] for _,addr,m,h,*_ in parts if matches(p,city,addr) and h]
        key=(p,city)
        if p=='세종':key=(p,'계')
        stat=market.get(key)
        details[code]={'city':city,'unsold':stat,'plans':sorted(localplans),'flow':flow,'flowCity':info.get('n',city),'jobs':people.get(code)}
    print('Context',len(nearby),len(projects),len(points),len(details),sum(1 for r in details.values() if r['unsold']),sum(1 for r in details.values() if r['flow']!=None),flush=True)
    write('context','initContext',dict(nearby=nearby,points=points,projects=projects,places=details,supply=supply['asOf'],migration=latest,unsold=unsoldDate,nps=period,end=d['months'][-1]))
if __name__=='__main__':run(sys.argv[1],Path(sys.argv[2]))
