"""Band statistics, trend scenarios and forward-only historical evaluation.
All inputs are public, committed price observations. Values are in 10,000 KRW.
"""
import base64, calendar, datetime as dt, gzip, json, math, sys
from pathlib import Path
from collections import defaultdict
from statistics import median
from auxiliary import weekly_rows

HOME=Path(__file__).resolve().parents[1]/'site'/'data'
H=(6,12,24)
PERSIST=(.95,1.35,1.70)
LOCAL=(.95,.8,.55)
def read(code):
    s=(HOME/(code+'.js')).read_text(encoding='utf-8')
    return json.loads(gzip.decompress(base64.b64decode(s.split("'")[-2])))
def clip(x):
    return min(.12,max(-.12,x))
def bp(x):
    return round(10000*math.expm1(x))
def quant(a,p):
    p=p*(len(a)-1)
    k=int(p)
    return a[k]+(a[min(k+1,len(a)-1)]-a[k])*(p-k)
def lastday(m):
    y,mm=int(m[:4]),int(m[4:])
    return dt.date(y,mm,calendar.monthrange(y,mm)[1])
def read_indexes(file,d):
    # Map columns in the official weekly sheets by matching their recent histories.
    book=weekly_rows(file)
    series={}
    for j,title in enumerate(['매매지수','전세지수']):
        rr={r[0].date():r for r in book[title] if isinstance(r[0],dt.datetime) and r[1]}
        sample_dates=[dt.date.fromisoformat(s) for s in d['dates']]
        datekeys=sorted(rr)
        def rounded(n):return round(n,9) if isinstance(n,(int,float)) else None
        lookup={tuple(rounded(rr[day][i]) if day in rr else None for day in sample_dates):i for i in range(1,len(rr[datekeys[-1]]))}
        for prov,city,t,x,y in d['idx']:
            i=lookup.get(tuple((x,y)[j]))
            if i is None: raise ValueError('R-ONE and catalog do not match')
            k=(prov,city)
            if k not in series: series[k]=[{},{}]
            series[k][j]={day:rr[day][i] for day in datekeys if isinstance(rr[day][i],(float,int)) and rr[day][i]>0}
    def changes(prov,city,ym):
        # A seven-day buffer ensures the observation would have been published.
        stop=lastday(ym)-dt.timedelta(days=7)
        for key in ((prov,city),(prov,prov),('','전국')):
            if key not in series:continue
            sales,rent=series[key]
            day=max((t for t in sales if t<=stop and t in rent),default=None)
            if day is None or (stop-day).days>17:continue
            old=day-dt.timedelta(weeks=26)
            if old not in sales or old not in rent: continue
            return math.log(sales[day]/sales[old]),math.log(rent[day]/rent[old]),key[1],day.isoformat()
        raise ValueError('Missing historical indices')
    return changes

def trend(groups,cut):
    signals=[]
    market=[]
    for a,band,trades in groups:
        left=[];right=[]
        for m,p in trades:
            if cut-6<m<=cut:
                (left if m<=cut-3 else right).append(p)
        n=min(len(left),len(right))
        if n and len(left)+len(right)>=3:
            x=math.log(median(right)/median(left))
            if n>=2:market.append(x)
            signals.append((a,band,median(left+right),x,n))
    return signals,median(market) if len(market)>=10 else None,len(market)
def region_signal(peer,idx):
    sale,rent=map(clip,idx[:2])
    return .55*sale+.20*rent+.25*(clip(2*peer) if peer is not None else sale)
def model(records,region):
    # Assumed contributions, not a fit to the evaluation window.
    for i,b,price,x,n in records:
        weight=.35*n/(n+5)
        own=weight*(clip(2*x)-region)
        yield i,b,price,x,n,[g*region+l*own for g,l in zip(PERSIST,LOCAL)]
def evaluate(vals):
    model_errors=sorted(abs(e) for e,base in vals)
    ape=[abs(math.exp(-e)-1)*100 for e,_ in vals]
    naive=[abs(math.exp(-v)-1)*100 for _,v in vals]
    return [len(vals),round(median(ape),2),round(median(naive),2),round(quant(model_errors,.8),6)]
def audit_summary(segments,attempted):
    """Keep missing outcomes in the denominator. Compare identical observations."""
    flat=[q for window in segments.values() for q in window]
    by_cut=[evaluate(window) for window in segments.values() if window]
    summary=evaluate(flat) if flat else [0,None,None,None]
    return summary+[attempted,len(by_cut),sum(row[1]<row[2] for row in by_cut)]
def run(file):
    d=read('catalog');months=d['months']
    indexes=read_indexes(file,d)
    mapping={int(m):i+1 for i,m in enumerate(months)}
    reports={h:defaultdict(list) for h in H}
    # Rank by observed inputs first. Count follow-up availability separately.
    rankcheck={h:[] for h in H}
    districts=defaultdict(list)
    for i,r in enumerate(d['names']):districts[r[0]].append((i,r[1]))
    pred={};features={};rank=[];seen=0;audit={}
    for code,apts in districts.items():
        data=read(code);prov,city=d['places'][code][:2]
        groups=[];future={};dates84={}
        for i,j in apts:
            sale,rent=data[j]
            bb=defaultdict(list)
            for day,area,price,*_ in sale:
                bb[int(area)].append((mapping[day//100],price))
            for band,items in bb.items():
                if len(items)<3:continue
                groups.append((i,band,items))
                future[i,band]=items
                if band==84:dates84[i]=[r[0] for r in sale if int(r[1])==84]
            for t,items in enumerate([sale,rent]):
                by=defaultdict(list)
                for day,area,p,*_ in items:
                    if day//100<int(months[-12]):break
                    by[-1].append((day,area,p))
                    by[int(area)].append((day,area,p))
                for band,group in by.items():
                    values=[]
                    for lookback in [3,6,12]:
                        first=int(months[-lookback])
                        now=[r for r in group if r[0]//100>=first]
                        if not now:values.append(None);continue
                        prev=[r[2] for r in group if r[0]//100<first] if lookback==6 else []
                        mid=median(r[2] for r in now)
                        diff=round(10000*(mid/median(prev)-1)) if len(prev)>=3 and len(now)>=3 and band>=0 else None
                        values.append([len(now),mid,max(r[2] for r in now),round(median(r[2]*3.3/r[1] for r in now)),diff])
                    rank.append([i,t,band,group[0][0],group[0][1],group[0][2],*values])
        local={h:defaultdict(list) for h in H}
        attempts={h:0 for h in H}
        history=[]
        for cut in [6,9,12,15,18,21,24,27,30,36]:
            change=indexes(prov,city,months[cut-1])
            signals,peer,n=trend(groups,cut)
            region=region_signal(peer,change)
            # Recreate each apartment's old estimates on demand, using the same
            # district input and no transactions after this cutoff.
            history.append([months[cut-1],region])
            if cut==36:
                features[code]=[bp(change[0]),bp(change[1]),*change[2:],None if peer==None else bp(peer),n]
            boards=defaultdict(list)
            for i,b,base,x,count,logs in model(signals,region):
                if cut==36:
                    pred.setdefault(i,{})[b]=[bp(x),count,*[bp(v) for v in logs]]
                    seen+=1
                    continue
                for h,v in zip(H,logs):
                    if cut+h>36:continue
                    attempts[h]+=1
                    obs=[p for m,p in future[i,b] if cut+h-6<m<=cut+h]
                    if b==84:
                        past=[m for m,p in future[i,b] if cut-6<m<=cut]
                        last=max(day for day in dates84[i] if day//100<=int(months[cut-1]))
                        boards[h].append((bp(v),len(past),last,-i,median(obs)/base-1 if len(obs)>=3 else None))
                    if len(obs)<3:continue
                    truth=math.log(median(obs)/base)
                    reports[h][months[cut-1]].append((truth-v,truth))
                    local[h][months[cut-1]].append((truth-v,truth))
            for h,entries in boards.items():
                if len(entries)<10:continue
                realized=[r[-1] for r in entries if r[-1] is not None]
                if len(realized)<10:continue
                ref=median(realized)
                top=sorted(entries,reverse=True)[:len(entries)//5]
                rankcheck[h].extend((None if r[-1] is None else r[-1]-ref) for r in top)
        audit[code]={'history':history,'by':{h:audit_summary(local[h],attempts[h]) for h in H}}
    results={}
    for h,segments in reports.items():
        flat=[q for chunk in segments.values() for q in chunk]
        results[h]={'all':evaluate(flat),'cuts':{k:evaluate(v) for k,v in sorted(segments.items())}}
        available=[x for x in rankcheck[h] if x is not None]
        results[h]['top84']=[len(rankcheck[h]),len(available),sum(x>0 for x in available),round(100*median(available),2)]
        print(h,results[h],flush=True)
    report={'end':months[-1],'rank':rank,'features':features,'pred':pred,'eval':results,'count':seen,'sites':len(pred),'audit':audit}
    encoded=base64.b64encode(gzip.compress(json.dumps(report,ensure_ascii=False,separators=(',',':'),allow_nan=False).encode(),compresslevel=6,mtime=0)).decode()
    (HOME/'stats.js').write_text("initStats('"+encoded+"');\n",encoding='utf-8')
    print('Rows',len(rank),'forecasts',seen,'complexes',len(pred),'bytes',len(encoded),flush=True)
if __name__=='__main__':
    run(sys.argv[1])
