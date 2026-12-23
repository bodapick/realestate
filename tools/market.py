"""Rebuild score comparisons and freeze a first genuinely prospective cohort."""
import json, gzip, math, sys
from collections import defaultdict
from statistics import median
from current import read,write
from insights import H,bp,trend,model,stabilize,pulse,refine
import market_inputs as source
import stages

COHORT=source.BASE.with_name('value-v5-202611.json.gz')
def clamp(x):return max(0,min(100,x))
def distance(p,q):
    a,b,c,d=map(math.radians,[*p,*q])
    z=math.sin((a-c)/2)**2+math.cos(a)*math.cos(c)*math.sin((b-d)/2)**2
    return math.floor(.5+12742000*math.atan2(math.sqrt(z),math.sqrt(1-z)))

def grade(a,atlas,near):
    item=atlas['facts'].get(a[2])
    if not item or a[9]!=1 or not near:return
    ids,bus,shops=item
    schools=[distance(a[7:9],atlas['primary'][key][1:3]) for key in ids if key in atlas['primary']]
    if not schools or not (near[0] or bus):return
    def prox(m,k):return 0 if m is None else clamp(110-m/k*100)
    def shop(*ks):return sum(prox(shops[k],1000) for k in ks)/len(ks)
    items=[(.65*prox(near[0][0] if near[0] else None,1800)+.35*prox(bus[0] if bus else None,750),25),
           (.8*prox(min(schools),1600)+.2*shop(6,14),20),(shop(1,2,7,0,8,12),20),(shop(3,4,5),10)]
    if near[2]:items.append((prox(near[2][0],1300),10))
    r=atlas['residential'].get(a[2])
    if r and r[0] and r[1]:items.append((clamp(100*r[1]/r[0]/1.5),5))
    return math.floor(.5+sum(x*w for x,w in items)/sum(w for _,w in items))

def context(reg,annual,jobs):
    supply=sum(p[1] for p in reg['plans'])
    items=[clamp(50+reg['flow']/100) if reg['flow'] is not None else None,
           100*jobs.index(reg['jobs'])/len(jobs) if reg['jobs'] else None,
           clamp(100-reg['unsold'][0]/annual*200) if reg['unsold'] and annual else None,
           clamp(100-supply/annual*100/3) if supply and annual else None]
    return [x for x in items if x is not None]

def scores(base,change,old,inputs,h,location,local,count):
    rate=.04/12
    payment=base*.5*rate/(1-(1+rate)**-360)
    region=inputs[0]
    strength=min(1,max(.25,abs(region)/.035))
    scale=min(1,max(.15,abs(region)/.02))*strength*(1.15 if region>0 else .7)
    reg=region*({6:.95,12:1.35}[h]*scale if h<24 else 1.70)
    def score(x,ref,liquidity):
        price=50+25*math.tanh(x/10)+25*math.tanh((x-100*math.expm1(ref))/2)
        # Same band, same six complete months, before the follow-up window.
        # Diminishing returns limit the advantage of very large complexes.
        market=(50-liquidity)*price+liquidity*100*count/(count+10)
        total=(market+20*location+6*100/(1+payment/200)+6*sum(local))/(76+6*len(local))
        return math.floor(total*10+.5)/10
    j=H.index(h)
    previous=stabilize(reg,j,*inputs[:4])
    current=refine(previous,j,region,inputs[1],pulse(inputs[4],inputs[2],region))
    price=50+25*math.tanh(change/10)+25*math.tanh((change-100*math.expm1(current))/2)
    direct=(71*(.8*price+.2*100*count/(count+10))+29*location)/100
    return score(change,current,10),score(old,previous,0),change,old,score(change,current,0),score(old,previous,10),math.floor(direct*10+.5)/10

def collect(buckets,entries):
    # Select before checking whether any particular home resold.
    if len(entries)<10:return
    actual=[r[-1] for r in entries if r[-1] is not None]
    if len(actual)<10:return
    ref=median(actual)
    for k,bucket in enumerate(buckets):
        top=sorted(entries,key=lambda r:(-r[0][k],-r[1],r[2]))[:len(entries)//5]
        bucket.extend(None if r[-1] is None else r[-1]-ref for r in top)

def summary(bucket):
    valid=[v for v in bucket if v is not None]
    return [len(bucket),len(valid),sum(v>0 for v in valid),round(median(valid),2) if valid else None]

def representative(d,stats,atlas,ctx,districts):
    """Match the default one-band-per-home selection, including its trade-count tie break.

    Reuse historical district signals, never the current forecast. Location and the
    legacy regional covariates are a fixed snapshot, not historical vintages.
    """
    jobs=sorted(r['jobs'] for r in ctx['places'].values() if r['jobs'])
    city={c:(v[0],v[1].split()[0]) for c,v in d['places'].items()}
    annual=defaultdict(int)
    for a in d['names']:
        if a[10]:annual[city[a[0]]]+=a[10][3]
    months={int(m):k+1 for k,m in enumerate(d['months'])}
    boards=defaultdict(list)
    local_results={h:[[],[],[]] for h in H}
    for code,homes in districts.items():
        rows=read(code)
        local=context(ctx['places'][code],annual[city[code]],jobs)
        groups=[];loc={};series={}
        for i,a in homes:
            location=grade(a,atlas,ctx['nearby'].get(str(i)))
            if location is None:continue
            loc[i]=location
            bands=defaultdict(list)
            for day,area,price,*_ in rows[a[1]][0]:
                bands[int(area)].append((months[day//100],price))
            for b,obs in bands.items():
                if len(obs)<3:continue
                series[i,b]=obs
                groups.append((i,b,obs))
        for ym,*inputs in stats['audit'][code]['history']:
            cut=months[int(ym)]
            if cut+min(H)>len(months):continue
            picks={}
            # Break volume ties in the catalog order visible at that cutoff.
            # A later resale must not decide which of two bands represents a home.
            first={}
            for i,a in homes:
                if i not in loc:continue
                for ix,(day,area,*_) in enumerate(rows[a[1]][0]):
                    when=months[day//100]
                    if when<=cut-6:break
                    if when<=cut:first.setdefault((i,int(area)),ix)
            for i,b,base,_,_,logs,control in model(trend(groups,cut)[0],*inputs):
                count=sum(cut-6<m<=cut for m,_ in series[i,b])
                if i not in picks or (count,-first[i,b])>(picks[i][0],-first[i,picks[i][1]]):
                    picks[i]=(count,b,base,logs,control)
            for j,h in enumerate(H):
                if cut+h>len(months):continue
                batch=[]
                for i,(count,b,base,logs,control) in picks.items():
                    v=scores(base,bp(logs[j])/100,bp(control[j])/100,inputs,h,loc[i],local,count)
                    follow=[p for m,p in series[i,b] if cut+h-6<m<=cut+h]
                    actual=100*(median(follow)/base-1) if len(follow)>=3 else None
                    batch.append(((v[6],v[0],v[2]),count,i,actual))
                collect(local_results[h],batch)
                boards[h,ym].extend(batch)
    result={}
    for h in H:
        pooled=[[],[],[]];cuts={}
        for (term,ym),rows in sorted(boards.items()):
            if term!=h:continue
            samples=[[],[],[]]
            collect(samples,rows)
            if not samples[0]:continue
            cuts[ym]=[summary(b) for b in samples]
            for target,part in zip(pooled,samples):target.extend(part)
        result[h]=dict(nation=[summary(b) for b in pooled],local=[summary(b) for b in local_results[h]],cuts=cuts)
    return result

def compare(d,stats,atlas,ctx,districts,freeze):
    jobs=sorted(r['jobs'] for r in ctx['places'].values() if r['jobs'])
    city={c:(v[0],v[1].split()[0]) for c,v in d['places'].items()}
    annual=defaultdict(int)
    for a in d['names']:
        if a[10]:annual[city[a[0]]]+=a[10][3]
    months={int(m):k+1 for k,m in enumerate(d['months'])}
    back={h:[[] for _ in range(6)] for h in H}
    by_cut={h:defaultdict(lambda:[[],[],[]]) for h in H}
    saved=defaultdict(list)
    past={}
    if COHORT.exists():past=json.loads(gzip.decompress(COHORT.read_bytes()))
    elif not freeze:raise FileNotFoundError(COHORT)
    actuals={}
    for code,homes in districts.items():
        rows=read(code)
        local=context(ctx['places'][code],annual[city[code]],jobs)
        groups=[];loc={};series={}
        for i,a in homes:
            trades=[(months[day//100],p) for day,area,p,*_ in rows[a[1]][0] if int(area)==84]
            if a[2] in past.get('keys',{}):actuals[a[2]]=trades
            if len(trades)<3 or len(local)<2:continue
            location=grade(a,atlas,ctx['nearby'].get(str(i)))
            if location is None:continue
            loc[i]=location
            series[i]=trades
            groups.append((i,84,trades))
        for ym,*inputs in stats['audit'][code]['history']:
            cut=months[int(ym)]
            board={h:[] for h in H}
            for i,b,base,x,n,logs,old in model(trend(groups,cut)[0],*inputs):
                trades=series[i]
                count=sum(cut-6<m<=cut for m,p in trades)
                values=[scores(base,bp(v)/100,bp(o)/100,inputs,h,loc[i],local,count) for h,v,o in zip(H,logs,old)]
                if cut==36:
                    if freeze:saved[code].append([d['names'][i][2],base,count,[v[:3] for v in values]])
                    continue
                for h,score in zip(H,values):
                    if cut+h>36:continue
                    obs=[p for m,p in trades if cut+h-6<m<=cut+h]
                    board[h].append((score,count,i,100*(median(obs)/base-1) if len(obs)>=3 else None))
            for h in H:
                collect(back[h],board[h])
                if board[h]:collect(by_cut[h][ym],board[h])
    if freeze:
        assert not past and d['months'][-1]=='202611'
        past={'end':'202611','rows':saved,'keys':{v[0]:1 for group in saved.values() for v in group}}
        COHORT.write_bytes(gzip.compress(json.dumps(past,separators=(',',':')).encode(),mtime=0))
    verified={}
    for idx,h in enumerate(H):
        start=int(past['end'])
        month=start%100-1+h
        target=(start//100+month//12)*100+month%12+1
        if target not in months or months[target]<6:continue
        buckets=[[],[],[]]
        for group in past['rows'].values():
            entries=[]
            for i,(key,base,count,values) in enumerate(group):
                obs=[p for m,p in actuals.get(key,[]) if months[target]-6<m<=months[target]]
                entries.append((values[idx],count,i,100*(median(obs)/base-1) if len(obs)>=3 else None))
            collect(buckets,entries)
        verified[h]=[summary(v) for v in buckets]
    cuts={h:{ym:[summary(b) for b in arr] for ym,arr in sorted(group.items()) if arr[0]}
          for h,group in by_cut.items()}
    return {'back':{h:[summary(v) for v in arr] for h,arr in back.items()},'cuts':cuts,'verified':verified,
            'origin':past['end'],'saved':len(past['keys'])}

def run(data,freeze=False):
    d,stats,atlas,ctx=map(read,['catalog','stats','atlas','context'])
    districts=defaultdict(list)
    for i,a in enumerate(d['names']):districts[a[0]].append((i,a))
    rows,other=source.district_projects(d,data)
    links={code:source.project_links(districts[code],group) for code,group in rows.items()}
    audit=compare(d,stats,atlas,ctx,districts,freeze)
    audit['representative']=representative(d,stats,atlas,ctx,districts)
    print('Scores',audit,'Projects',sum(map(len,rows.values())),'Candidates',sum(map(len,links.values())))
    milestones=stages.group(d,districts,'--cached' in sys.argv)
    regime=json.loads(source.BASE.with_name('regime.json').read_text('utf8'))
    write('forces','initForces',dict(end=stats['end'],scores=audit,rows=rows,links=links,other=other,total=len(data['rows']),
          milestones=milestones,regime=regime,
          **{k:data[k] for k in ['rates','checked','survey','asof']}))

if __name__=='__main__':
    data=source.CACHE if '--cached' in sys.argv else source.BASE
    run(json.loads(data.read_text('utf8')),'--freeze' in sys.argv)
