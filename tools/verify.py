"""Verify the catalog, region file pointers and all price, area and count summaries."""
from pathlib import Path
import gzip, json, base64, datetime, re, math, hashlib
from collections import defaultdict
from statistics import median
folder=Path(__file__).resolve().parents[1]/'site'/'data'
def unpack(name):
    assert re.fullmatch('network|footIndex|noticePoints|catalog|forces|stats|rolling|peers|stores|atlas|stops|history|linked|shops/[0-9]+-[0-9]+|context|[0-9]{5}',name)
    payload=(folder/(name+'.js')).read_text(encoding='utf-8').split("'")[-2]
    return json.loads(gzip.decompress(base64.b64decode(payload,validate=True)))
d=unpack('catalog')
stores=unpack('stores')
def verify_atlas():
    v=unpack('atlas')
    assert v['period']==stores['period']==unpack('history')['after']
    assert v['end']==d['months'][-1] and len(v['stations'])>300
    assert set(v['facts'])=={a[2] for a in d['names'] if a[9]==1}
    stops=unpack('stops')
    assert len(stops)>100000 and len(v['residential'])>10000
    encoded = (folder.parents[1]/'worker/stops.mjs').read_text('utf-8')
    groups = json.loads(encoded.removeprefix('export default ').strip().removesuffix(';'))
    assert all(len(s.split()) == 256 for s in groups[:-1])
    assert [pair.split(':')[1] for group in groups for pair in group.split()] == [s[3] for s in stops]
    for ids,bus,shops in v['facts'].values():
        assert all(k in v['primary'] for k in ids)
        if bus:
            assert 0<=bus[0]<=1000 and v['busInfo'][str(bus[1])]==stops[bus[1]][:3]
        assert len(shops)==15 and all(m is None or 0<=m<=1000 for m in shops)
    linked=unpack('linked')
    assert all(len(row['head'])==12 for row in linked['home']['rows'].values())
    directory=linked.get('tago',{})
    cities=directory.get('cities',{})
    keys={code+'-'+rid for code,(date,city,lines) in cities.items() for rid in lines}
    assert all(len(row)==6 for _,_,lines in cities.values() for row in lines.values())
    for rid,(date,items) in directory.get('paths',{}).items():
        assert rid in keys and len(items)>1
        assert all(n and 32<y<40 and 123<x<133 for n,y,x in items)
    if cities:print('TAGO verified',len(cities),'areas',len(keys),'routes',len(directory.get('paths',{})),'patterns')
    assert all(len(r)==4 for _,rows in linked['bus']['rows'].values() for r in rows)
    print('Atlas',len(v['facts']),'buildings',len(v['residential']),'bus stops',len(stops))
verify_atlas()
def verify_transport():
    rail=unpack('network')
    foot=unpack('footIndex')
    assert foot['edges']>1000000 and len(rail['stops'])>=rail['served']>600
    assert set(rail['parts'])=={'rail'} and all(row[3]==1 for row in rail['stops'])
    assert rail['served']==len({s for row in rail['routes'] for s in row[2]})
    assert rail['trips']==sum(row[3] for row in rail['routes'])
    sizes={}
    for group,files in [('foot',foot['tiles']),('departures',rail['parts'])]:
        for name,pointer in files.items():
            assert re.fullmatch('([0-9]+-[0-9]+|rail)',name)
            assert re.fullmatch(re.escape(name)+'-[0-9a-f]{12}',pointer)
            raw=(folder/group/(pointer+'.js')).read_text('utf8').split("'")
            assert raw[1]==name and raw[0]==('footTile(' if group=='foot' else 'initClocks(')
            data=base64.b64decode(raw[3],validate=True)
            assert hashlib.sha256(data).hexdigest()[:12]==pointer[-12:]
            sizes[name]=len(gzip.decompress(data))
            if name=='rail':clocks=gzip.decompress(data)
    cursor=0
    def read_clock():
        nonlocal cursor
        value=0
        for shift in range(0,35,7):
            byte=clocks[cursor]
            cursor+=1
            value+=(byte&127)<<shift
            if byte<128:return value
        raise ValueError('Invalid rail time')
    assert rail['railCount']==sum(r[3] for r in rail['routes'] if r[1]==1)>6500
    metro=rail.get('seoulDates',{})
    assert all(re.fullmatch('서울[1-9]호선',name) and any(r[0]==name for r in rail['routes']) for name in metro)
    for label,kind,ids,n,k,offset,*extra in rail['routes']:
        assert metro.get(label.split()[0],extra[0])==extra[0]
        assert len(extra)==1 and extra[0]>='2025-01-01' and datetime.date.fromisoformat(extra[0])
        assert kind==1 and n and k in rail['parts'] and 0<=offset<sizes[k]
        assert len(ids)>1 and min(ids)>=0 and max(ids)<len(rail['stops'])
        assert offset==cursor
        for _ in range(n):
            departure=read_clock()
            for index in range(len(ids)):
                delta,flags=read_clock(),read_clock()
                assert (flags&3)==(2 if index==0 else 1 if index==len(ids)-1 else 0)
                assert delta<=3600 and flags//4<=1800
                departure+=delta+flags//4
                assert departure<30*3600
    assert cursor==len(clocks)
    for raw,y,x,quality in unpack('noticePoints').values():
        assert raw and 32<y<40 and 123<x<133 and quality in (1,2)
    assert sum(a[9]==1 for a in d['names'])==d['totals']['geo1']
    print('Transport',rail['trips'],'runs',rail['served'],'stops',foot['edges'],'walk edges',len(unpack('noticePoints')),'notice locations')
verify_transport()
observed=[0]*len(stores['types'])
for tile,stamp in stores['tiles'].items():
    assert re.fullmatch('[0-9]+-[0-9]+',tile)
    assert hashlib.sha256((folder/'shops'/(tile+'.js')).read_bytes()).hexdigest()[:16]==stamp
    for cell,rows in unpack('shops/'+tile).items():
        iy,ix=map(int,cell.split('/'))
        assert tile==f'{iy//20}-{ix//20}'
        for dy,dx,kind,name,meal,label,addr in rows:
            assert 0<=dy<2000 and 0<=dx<2000 and 0<=kind<len(observed) and name
            assert 0<=label<len(stores['labels']) and isinstance(addr,str)
            assert (0<=meal<len(stores['meals'])) if kind==7 else meal==-1
            observed[kind]+=1
assert stores['counts']==observed and stores['count']==sum(observed)>1000000 and observed[7]>300000
print('Store records',stores['count'])
del stores
stats=unpack('stats')
forces=unpack('forces')
assert forces['end']==stats['end'] and forces['rates']==sorted(forces['rates'])
assert len(forces['rates'])>=15 and forces['rates'][-1][0]<=forces['checked'] and forces['asof']<=forces['survey']
assert sum(map(len,forces['rows'].values()))>=1200 and forces['scores']['saved']>1000
assert forces['total']>=sum(map(len,forces['rows'].values()))
assert re.fullmatch('apt-data-[0-9a-f]{40}',forces['regime']['revision'])
for code,history in forces['milestones'].items():
    for name,dates,source,asof in history['rows']:
        assert name and source.startswith(('https://cleanup.seoul.go.kr/','https://www.gg.go.kr/','https://www.data.go.kr/',
            'https://www.daegu.go.kr/','https://renewal.incheon.go.kr/','https://hreas.gwangju.go.kr/','https://ulsan.go.kr/'))
        assert dates and dates==sorted(dates) and all(0<=step<=6 and datetime.date.fromisoformat(day).isoformat()<=asof for day,step in dates)
    for i,ids in history['links'].items():
        assert d['names'][int(i)][0]==code and max(ids)<len(history['rows'])
for code,links in forces['links'].items():
    for i,idx in links.items():
        assert d['names'][int(i)][0]==code and all('재건축' in forces['rows'][code][j][2] for j in idx)
peers=unpack('peers');context=unpack('context')
assert context['end']==peers['end']==stats['end']
assert context['places'].keys()==d['places'].keys()
assert all(d['names'][int(i)][9]==1 and len(items)==5 for i,items in context['nearby'].items())
assert peers['count']==sum(len(v) for v in peers['peers'].values())
for i,areas in peers['peers'].items():
    a=d['names'][int(i)]
    for band,(own,mid,past,mad,delta,stable,picks) in areas.items():
        assert 3<=len(picks)<=8 and own[0]>=3 and own[1]>0
        assert abs(mid-median(v[3] for v in picks))<.002
        assert abs((own[1]/mid/(1+(past or 0)/20000)-1)*10000-delta)<4
        assert not stable or (past is not None and mad<=1500 and own[0]>=5 and len(picks)>=4)
        for j,meters,n,unit,floor in picks:
            b=d['names'][j]
            assert j!=int(i) and b[0]==a[0] and abs(a[6]-b[6])<=8 and 60<=meters<=4000 and n>=3
feed=d.get('feed')
if feed:
    assert feed['months'][0]>d['months'][-1] and feed['months'][-1]==feed['asof'][:7].replace('-','')
    assert feed['count']==[sum(len(g[t]) for g in feed['data'].values()) for t in [0,1]]
    for i,groups in feed['data'].items():
        assert int(i)<len(d['names']) and len(groups)==2
        for group in groups:
            assert group==sorted(group,key=lambda x:-x[0])
            for day,ar,p,*_ in group:
                assert str(day//100) in feed['months'] and p>0 and ar>0
                assert datetime.datetime.strptime(str(day),'%Y%m%d').date()<=datetime.date.fromisoformat(feed['asof'][:10])
    print('Feed',feed['asof'],feed['count'])
print('Peer bands',peers['count'],'proximity',len(context['nearby']))
assert d['months'][-1]==stats['end'] and stats['sites']==len(stats['pred'])
assert stats['count']==sum(len(bands) for bands in stats['pred'].values())
assert set(stats['features'])==set(d['places'])
assert set(stats['audit'])==set(d['places'])
for horizon,series in stats['eval'].items():
    assert len(series['cuts'])=={6:9,12:7,24:3}[int(horizon)]
    assert all(math.isfinite(v) and v>=0 for v in series['all'])
    assert sum(v[0] for v in series['cuts'].values())==series['all'][0]
    assert sum(v['by'][horizon][0] for v in stats['audit'].values()) == series['all'][0]
    n,err,up,down=series['rateTest']
    earlier=forces['regime']['rising'][horizon]
    assert sum(v[1] for v in earlier['monthlyCuts'].values())==earlier['monthly'][0]
    assert not earlier['monthlyCuts'].keys() & earlier['cuts'].keys()
    if horizon=='12':
        monthly=series['monthly']
        assert len(monthly)==19 and set(series['cuts'])<=monthly.keys()
        assert sum(row[0] for row in monthly.values())==series['pooled'][0]==n+series['extra'][0]
        spike=series['surge']
        by_shift=earlier['byShift']
        months={**earlier['cuts'],**earlier['monthlyCuts']}
        assert sum(x['errors'][0] for x in by_shift.values())==earlier['sum'][0]+earlier['monthly'][0]
        for key,segment in by_shift.items():
            assert segment['months']==sorted(m for m,v in months.items() if round(v[0]*100)==int(key))
            assert segment['errors'][0]==sum(months[m][1] for m in segment['months'])
        for field in ('hits','wrong','flags','rises','flat'):
            assert [sum(x['surge'][field][j] for x in by_shift.values()) for j in (0,1)]==earlier['surge'][field]
        for check in (spike,earlier['surge'],*(x['surge'] for x in by_shift.values())):
            assert all(0<=x<=min(y,check['errors'][0]) for x,y in zip(check['hits'],check['flags']))
            assert all(0<=z<=x<=y for x,y,z in zip(check['wrong'],check['rises'],check['flat']))
    assert sum(row[1] for row in earlier['cuts'].values())==earlier['sum'][0]
    assert len(earlier['cuts'])==12 and earlier['early'][0]+earlier['recent'][0]==earlier['sum'][0] and all(v[0]>0 for v in earlier['cuts'].values())
    assert all(0<=v<100 for v in earlier['sum'][1:])
    for j in range(3):
        assert all(sum(v[j][k] for v in forces['scores']['cuts'][horizon].values())==forces['scores']['back'][horizon][j][k] for k in range(3))
    assert n==series['all'][0] and math.isfinite(err) and up+down<=len(series['cuts'])
    assert series['comparison'][0]==series['all'][0] and series['eligible']>=len(series['prior'])
    assert set(series['remaining'])=={k for k,v in stats['audit'].items() if (r:=v['by'][horizon])[0]>=200 and r[5]>=3 and r[1]>=r[2]}
    for n,observed,over,delta in forces['scores']['back'][horizon]:
        assert n>=observed>=over>0 and math.isfinite(delta)
    results=forces['scores']['representative'][horizon]
    assert results['cuts'] and len(results['nation'])==len(results['local'])==3
    for n,observed,over,delta in results['nation']+results['local']:
        assert n>=observed>=over>=0 and observed and math.isfinite(delta)
    for j,row in enumerate(results['nation']):
        assert row[:3]==[sum(cut[j][k] for cut in results['cuts'].values()) for k in range(3)]
    for district in stats['audit'].values():
        hist = district['history']
        assert sum(v[0] for v in district['yearly'].values())==district['by']['12'][0]
        assert all(len(v)==7 and min(v[4:])>=0 for v in district['yearly'].values())
        assert [row[0] for row in hist] == [d['months'][i-1] for i in (6,9,12,15,18,21,24,27,30,36)]
        assert all(math.isfinite(r) and abs(r)<=.120001 for _,r,*_ in hist)
        size, model, naive, err, eligible, cuts, wins = district['by'][horizon]
        comp=district['comparison'][horizon]
        assert comp[0]==size and 0<=sum(comp[-2:])<=size
        assert 0 <= size <= eligible and 0 <= wins <= cuts <= len(series['cuts'])
        assert (not size and model is naive is err is None) or (size and min(model,naive,err)>=0)
    top,observed,over,_=series['top84']
    assert 0<=over<=observed<=top and observed>0
ranked={(r[0],r[1],r[2]):r for r in stats['rank']}
assert len(ranked)==len(stats['rank'])
rolling=unpack('rolling')
assert rolling['end']==d['months'][-1] and rolling['asof']==(feed and feed['asof'])
current={tuple(r[:3]):r for r in rolling['rank']}
assert len(current)==len(rolling['rank'])
if feed:
    timeline=d['months']+feed['months']
    starts=[int(timeline[-n]) for n in (3,6,12)]
def check_current(i,t,trades):
    groups=defaultdict(list)
    for row in trades:
        if row[0]//100<starts[-1]:break
        groups[-1].append(row)
        groups[math.floor(row[1])].append(row)
    for band,group in groups.items():
        result=current.pop((i,t,band))
        assert result[3:6]==group[0][:3]
        for slot,month in enumerate(starts,6):
            window=[r for r in group if r[0]//100>=month]
            if not window:
                assert result[slot] is None
                continue
            prices=[r[2] for r in window]
            old=[r[2] for r in group if r[0]//100<month]
            diff=round(10000*(median(prices)/median(old)-1)) if slot==7 and band>=0 and min(len(old),len(prices))>=3 else None
            assert result[slot]==[len(prices),median(prices),max(prices),round(median(r[2]*3.3/r[1] for r in window)),diff]
assert len(d['places'])>=250
assert len(d['names'])==len(set(a[2] for a in d['names']))
assert [r[1] for r in d['idx'][:3]]==['전국','수도권','지방']
assert len(d['dates'])==53
for r in d['idx']:
    assert all(len(s)==53 and s[-1] and s[-1]>0 for s in r[3:])
assert len({(r[0],r[1]) for r in d['idx']})==len(d['idx'])
assert all(datetime.date.fromisoformat(ds) for ds in d['dates'])
sales,rents=0,0
last=None
dates={int(m) for m in d['months']}
tested=0
for i,a in enumerate(d['names']):
    if a[0]!=last:
        last=a[0]
        rows=unpack(last)
    assert a[9] in (0,1,2) and 32<a[7]<39 and 124<a[8]<132, a
    for t,items in enumerate(rows[a[1]]):
        if feed and a[0] not in feed['skipped']:
            expiry=feed['expired'].get(str(i),[{},{}])[t]
            newer=feed['data'].get(str(i),[[],[]])[t]
            check_current(i,t,newer+items)
            total=sum(x[0]//100>=int(d['months'][-12+len(feed['months'])]) for x in items)+len(newer)
            assert total==(a[10+t][3] if a[10+t] else 0)+len(newer)-sum(expiry.values())
        if t:rents+=len(items)
        else:sales+=len(items)
        if not items:
            assert a[10+t] is None
            continue
        assert items[0][:3]==a[t+10][:3],a
        assert sum(1 for r in items if r[0]//100>=int(d['months'][-12]))==a[t+10][3]
        prev=99999999
        for row in items:
            assert row[0]<=prev and row[1]>0 and row[2]>0 and row[0]//100 in dates and 1<=row[0]%100<=31,row
            prev=row[0]
        groups=defaultdict(list)
        for row in items:
            if row[0]//100<int(d['months'][-12]):break
            groups[-1].append(row)
            groups[math.floor(row[1])].append(row)
        for b,g in groups.items():
            checked=ranked.pop((i,t,b))
            assert checked[3:6]==g[0][:3]
            for slot,months in enumerate((3,6,12),6):
                window=[x for x in g if x[0]//100>=int(d['months'][-months])]
                if not window:
                    assert checked[slot] is None
                else:
                    prices=[x[2] for x in window]
                    assert checked[slot][:4]==[len(window),median(prices),max(prices),round(median(x[2]*3.3/x[1] for x in window))]
            if t==0 and b>=0:
                count6=checked[7][0] if checked[7] else 0
                count3=checked[6][0] if checked[6] else 0
                pred=stats['pred'].get(str(i),{}).get(str(b))
                assert bool(pred)==(0<count3<count6 and count6>=3)
                if pred:
                    assert pred[1]==min(count3,count6-count3) and all(abs(f)<3000 for f in pred[2:])
                    # Independent reconstruction of the signal used by the
                    # historical replay in site/projection.js, for every band.
                    recent=median(v[2] for v in g[:count3])
                    prior=median(v[2] for v in g[count3:count6])
                    assert abs((recent/prior-1)*10000-pred[0])<=.500001
                    _,region,shift,pace,sale,signals,lease_index=stats['audit'][a[0]]['history'][-1]
                    signal=max(-.12,min(.12,2*math.log(recent/prior)))
                    adjust=.35*pred[1]/(pred[1]+5)*(signal-region)
                    for j,(weight,local) in enumerate(((.95,.95),(1.35,.8),(1.7,.55))):
                        scale=min(1,max(.15,abs(region)/.02))
                        recent_move=.6*max(-.08,min(.08,math.log(recent/checked[7][1])))*pred[1]/(pred[1]+2)
                        growth=scale*(weight*region+recent_move) if j<2 else weight*region+local*adjust
                        base=checked[7][1]
                        strength=max(.25,min(1,abs(region)/.035))
                        prior6=[p[2] for p in g[count6:]]
                        drift=math.log(base/median(prior6)) if len(prior6)>=3 else 0
                        if j<2:
                            growth*=strength*(1.15 if region>0 else .7)
                            growth+=.2*max(-.04,min(.04,math.log(recent/base)))*strength
                        offset=sum(max(-.07,min(.07,math.log(v[2]/base))) for v in g[:count6])/count6
                        growth+=offset-.2*max(-.10,min(.10,drift))*(1-strength)
                        growth=min(.25,max(-.25,growth))
                        anchor=.7*offset+.2*min(.05,max(-.05,math.log(recent/base)))
                        if shift and shift>0:
                            keep=max(.4-.2*j,min(1,1.25-12.5*abs(region)) if shift<=.25 else 0)
                            growth=keep*growth+(1-keep)*(anchor-.01*min(1.5,shift))
                        elif j==1:
                            factor=max(.15,min(1.15,abs(pace)/(.015 if region>0 else .04)))
                            impulse=max(-.01,min(.01,(pace-max(-.10,min(.10,sale)))/4))
                            growth=(growth+2*(factor*(growth+impulse)+(1-factor)*anchor))/3
                        growth=min(.25,max(-.25,growth))
                        if shift and shift>0:
                            growth+=.3*max(-.05,min(.05,math.log(recent/base)))
                            if shift>.25:growth-=min(.02,max(0,region/4))
                            elif drift*region>0:growth+=keep*max(-.015,min(.015,drift/4))
                        elif j==1:
                            fast,left,right,up,down,count=signals
                            tight=1-min(1,abs(region)*20)
                            volume=max(-.7,min(.7,math.log((right+50)/(left+50))))
                            breadth=(up-down)/(count+20)
                            rebound=max(0,min(.8,2*volume,2*breadth,12*fast))
                            final=[p[2] for p in g[:count3] if p[0]//100==int(stats['end'])]
                            last=math.log(median(final)/base) if final else 0
                            growth*=(1-.55*tight)
                            growth+=.35*tight*anchor+.15*(min(.05,max(-.05,fast-pace))+min(.05,max(-.05,last)))
                            growth+=volume*.02+breadth*(.02*(1-tight)+(.015 if fast>0 else 0))+.025*tight*rebound
                        growth=min(.25,max(-.25,growth))
                        if j==1:
                            levels=[v[3] or 0 for v in g[:count6]]
                            floor_change=0
                            if min(levels)>0 and max(levels)>=6 and 3*sum(n<=2 for n in levels)>=count6:
                                upper=median(v[2] for v in g[:count6] if v[3]>3)
                                floor_change=min(.0175,max(0,.35*math.log(upper/base)))
                            if not shift or shift<=0:
                                broker=[v for v in g[:count6] if v[4]==0]
                                assert all(v[4] in (0,1) for v in g[:count6])
                                if b and (region<0 or base>450*b):growth+=max(-.01,min(.01,.01*math.log(base/(450*b))))
                                lower=[v[2] for v in broker if v[3] in (1,2)]
                                higher=[v[2] for v in broker if (v[3] or 0)>3]
                                if not lower or not higher or median(lower)>=median(higher):
                                    floor_change=0
                                if not floor_change and 2<=len(broker)<count6:
                                    ratio=median(v[2] for v in broker)/base
                                    growth+=min(.01,max(-.01,.25*math.log(ratio)))
                            growth=max(-.25,min(.25,growth+floor_change))
                            if b and shift and shift>0:
                                fast,left,right=signals[:3]
                                change=min(.015,max(-.015,.3*(fast-sale)))
                                change+=min(.004,max(-.004,(sale-lease_index)/10))
                                change+=min(.007,max(-.007,.01*math.log((50+right)/(50+left))))
                                if shift<=.25 and abs(growth)<.06:
                                    change+=min(.01,max(-.01,.01*math.log(base/(450*b))))*(1-abs(growth)/.06)
                                growth=min(.25,max(-.25,growth+change))
                                high=min(1,max(0,(growth-.015)*20))
                                direction=(signals[3]-signals[4])/(20+signals[5])
                                growth+=.012*max(-.45,min(.45,direction))*(1-.7*high)
                                growth+=min(.005,max(-.005,.10*(fast-pace)))
                                growth+=.30*min(1,max(0,2*shift-.5))*min(.03,max(-.03,fast-sale))
                                growth-=high*min(.01,max(-.01,.01*math.log(base/(450*b))))
                                growth=max(-.25,min(.25,growth))
                                stress=max(0,min(1,2*shift-.5))
                                exposure=.65*math.log(base/(230*b))+.35*math.log(base/16500)
                                brake=.05*stress*max(0,min(1,.6+20*region))*max(-1,min(1,exposure))
                                turn=.40*min(.025,max(-.025,fast-pace))
                                turn+=.20*min(.04,max(-.04,math.log(recent/base)-.04))
                                growth+=turn*(1-stress)*min(1,max(0,25*growth-.5))-brake
                            elif b and shift is not None:
                                price_m=base/b
                                gap=max(-.04,min(.04,sale-lease_index))
                                extra=gap*(.10 if gap>=0 else .25)
                                if price_m>450 and sale<0:
                                    cut=min(1,-100*sale)*min(1,max(0,(800-price_m)/300))
                                    extra-=.005*min(1,math.log(price_m/450))*cut
                                heat=min(1,max(0,(growth-.02)*20))
                                change=.03*max(-1,min(1,math.log(price_m/1000)))-.02*shift
                                extra+=heat*max(-.03,min(.03,change))
                                extra-=shift*.01*min(1,max(0,(price_m-650)/350))
                                growth=max(-.25,min(.25,growth+extra))
                                sparse=max(0,min(1,(45-signals[5])*.05))
                                if gap>0:growth-=gap*.10*max(0,min(1,-100*sale))
                                anchor=growth-min(.006,max(-.006,.1*drift))*max(0,1-abs(growth)/.03)
                                if gap<0:growth-=gap*.25*sparse
                                damp=max(.5*sparse,min(.6,50*(.005-region)))
                                size=abs(growth)
                                growth-=min(.006,max(-.006,.1*drift))*max(0,1-size/.03)
                                growth*=1-damp*max(0,1-25*size)
                                weight=max(0,min(1,lease_index*50))*max(0,min(1,1-signals[0]*100))
                                growth=(1-weight)*growth+weight*anchor
                                growth+=.023*min(1,max(0,(price_m-950)/550))*min(1,max(.4,.7+15*region))
                                growth=max(-.25,min(.25,growth))
                                flow=max(0,min(1,(signals[1]+signals[2]-800)/700))
                                offset_price=.015*max(0,min(1,(price_m-900)/400))
                                offset_price-=max(-.006,min(.006,.1*drift))+.003*max(0,1-50*abs(sale))
                                demand=.004*max(0,min(1,(price_m-400)/200))*max(0,min(1,50*lease_index))
                                demand*=max(0,min(1,.25-50*sale))*max(0,min(1,(signals[5]-40)/20))
                                impulse=.012*max(0,min(1,(growth-.035)/.03))*max(-1,min(1,math.log(price_m/900)))
                                premium=.02*min(1,max(0,(price_m-1400)/500))*min(1,max(0,40*growth))*min(1,max(0,2-25*growth))
                                growth+=max(0,1-25*abs(growth))*(flow*offset_price-demand)+impulse+premium
                            if b and shift is not None and lease_index is not None:
                                growth=max(-.25,min(.25,growth))
                                limit=lambda x:max(0,min(1,x))
                                flow=math.log((signals[2]+50)/(signals[1]+50))
                                direction=(signals[3]-signals[4])/(signals[5]+20)
                                if shift>0:
                                    breadth_weight=limit(4*direction)*limit((.1-flow)/.3)
                                    bonus=breadth_weight*(.05-.025*limit(drift/.08))
                                    bonus-=max(-.01,min(.01,drift/5))*limit(growth*25)
                                    drag=limit(exposure)*min(.025,max(0,.005-growth))
                                    growth+=stress*(limit(-exposure)*bonus-drag)
                                else:
                                    broad=limit(5*direction)*limit((direction-.05)/.15)
                                    support=broad*limit(lease_index/.015)*limit(-200*sale)*limit(2.5-10*flow)
                                    drag=limit(-100*lease_index)*limit(-5*direction)*limit((80-signals[5])/30)*limit(-flow/.15)
                                    growth+=.035*support*limit(1-25*abs(growth))-.003*drag*limit(2-100*abs(growth))
                                growth=max(-.25,min(.25,growth))
                                if shift>0:
                                    matched=limit((min(count3,count6-count3)-1)/3)
                                    strength_ok=limit((.1-flow)/.3)*limit(1.2-40*signals[0])*limit(40*region)
                                    growth+=.06*matched*strength_ok*limit(-exposure)*stress*limit(growth/.03)
                                else:
                                    pairs=signals[5]
                                    thin=limit(2-pairs/40)
                                    quiet=thin*limit(1-abs(direction)/.15)*limit((pairs-35)/10)*limit(-200*sale)
                                    reduction=.75*quiet*(max(-.025,min(.025,growth))+.30*max(-.03,min(.03,math.log(recent/base))))
                                    cooling=thin*limit((pace-signals[0])*100)*limit(lease_index*50)*max(-.005,min(.005,offset/4))
                                    tier=limit(pairs/100-1.5)*limit(1-50*abs(region))*max(-.01,min(.01,.02*math.log(base/(500*b))))
                                    growth+=limit(1-20*abs(growth))*(tier+cooling-reduction)
                        raw=10000*math.expm1(min(.25,max(-.25,growth)))
                        assert abs(raw-pred[2+j])<=.500001
                    tested+=1
assert not ranked and not current and tested==stats['count']
print('Verified rolling price ranks',len(rolling['rank']),rolling['asof'])
print('OK',len(stats['rank']),'rank series',tested,'scenario bands')
assert [sales,rents]==[d['totals']['molit'],d['totals']['rent']]
print('OK',d['built'],len(d['names']),'complexes',sales,'sales',rents,'leases',d['dates'][-1],len(d['idx']),'index series')
