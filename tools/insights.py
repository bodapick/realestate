"""Band statistics, trend scenarios and forward-only historical evaluation.
All inputs are public, committed price observations. Values are in 10,000 KRW.
"""
import base64, calendar, datetime as dt, gzip, json, math, sys
from pathlib import Path
from collections import defaultdict
from statistics import median
from auxiliary import weekly_rows
from rank_rows import rank_rows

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
            sale=math.log(sales[day]/sales[old])
            # Put both shorter windows on a 26-week scale, using the same
            # index, release buffer and fallback geography as the long window.
            def pace(weeks):
                start=day-dt.timedelta(weeks=weeks)
                x=26/weeks*math.log(sales[day]/sales[start]) if start in sales else sale
                return min(.10,max(-.10,x))
            return sale,math.log(rent[day]/rent[old]),key[1],day.isoformat(),(pace(8)+pace(13))/2,pace(4)
        raise ValueError('Missing historical indices')
    return changes

def floor_mix(sample,base):
    """Partially correct an unusually low-floor-heavy sample. Never alter reported prices."""
    if not sample or any(len(row)<3 or not row[2] or row[2]<1 for row in sample):return 0
    if sum(row[2]<=2 for row in sample)*3<len(sample) or max(row[2] for row in sample)<6:return 0
    mid=median(row[1] for row in sample if row[2]>=4)
    return .35*max(0,min(.05,math.log(mid/base)))

def price_mix(sample,base):
    """Keep the established model for historic feeds without transaction types."""
    floors=floor_mix(sample,base)
    if any(len(row)<4 or row[3] not in (0,1) for row in sample):
        return floors,None
    broker=[row for row in sample if not row[3]]
    if floors:
        low=[p for _,p,f,_ in broker if f in (1,2)]
        high=[p for _,p,f,_ in broker if f>=4]
        if low and high and median(high)>median(low):
            return floors,floors
    # Do not compensate twice when the direct sale was also on a low floor.
    if 2<=len(broker)<len(sample):
        return floors,.25*min(.04,max(-.04,math.log(median(t[1] for t in broker)/base)))
    return floors,0

def tier_effect(base,band,region):
    # 10k KRW per net sqm. A lower price alone is not a negative signal:
    # require a declining regional composite before reducing the estimate.
    if band<=0:return 0
    return .01*min(1,max(-1 if region<0 else 0,math.log(base/band/450)))

def trend(groups,cut):
    signals=[]
    market=[]
    for a,band,trades in groups:
        left=[];right=[]
        for trade in trades:
            m,p=trade[:2]
            if cut-6<m<=cut:
                (left if m<=cut-3 else right).append(p)
        n=min(len(left),len(right))
        if n and len(left)+len(right)>=3:
            x=math.log(median(right)/median(left))
            if n>=2:market.append(x)
            base=median(left+right)
            prices=left+right
            offset=sum(max(-.07,min(.07,math.log(p/base))) for p in prices)/len(prices)
            prior=[t[1] for t in trades if cut-12<t[0]<=cut-6] if cut>=12 else []
            drift=math.log(base/median(prior)) if len(prior)>=3 else 0
            last=[t[1] for t in trades if t[0]==cut]
            signals.append((a,band,base,x,n,math.log(median(right)/base),offset,drift,
                            math.log(median(last)/base) if last else 0,
                            price_mix([t for t in trades if cut-6<t[0]<=cut],base)))
    return signals,median(market) if len(market)>=10 else None,len(market)
def region_signal(peer,idx):
    sale,rent=map(clip,idx[:2])
    return .55*sale+.20*rent+.25*(clip(2*peer) if peer is not None else sale)
def calibrate(old,region,recent,offset,drift):
    # No district labels, realized direction, or future trades enter this rule.
    strength=min(1,max(.25,abs(region)/.035))
    trend_weight=strength*(1.15 if region>0 else .7)
    correction=offset-.20*max(-.10,min(.10,drift))*(1-strength)
    latest=.20*max(-.04,min(.04,recent))*strength
    return [max(-.25,min(.25,correction+(v*trend_weight+latest if j<2 else v))) for j,v in enumerate(old)]

def stabilize(v,j,region,shift,pace,sale,recent=0,offset=0):
    anchor=.7*offset+.2*min(.05,max(-.05,recent))
    if shift is not None and shift>0:
        # Avoid extrapolating a boom through a tightening cycle. A single
        # quarter-point move leaves modest local trends intact.
        keep=(.4,.2,0)[j]
        if shift<=.25:keep=max(keep,min(1,1-(abs(region)-.02)/.08))
        v=keep*v+(1-keep)*(anchor-.01*min(1.5,shift))
    elif j==1:
        strength=min(1.15,max(.15,abs(pace)/(.015 if region>0 else .04)))
        accel=.25*min(.04,max(-.04,pace-min(.10,max(-.10,sale))))
        v=(v+2*(strength*(v+accel)+(1-strength)*anchor))/3
    return min(.25,max(-.25,v))

def activity(records,volumes,cut,fast):
    # Count all confirmed sales, even if that band never reaches the
    # threshold for a forecast. Breadth uses only matched active bands.
    left=sum(volumes[t] for t in range(cut-5,cut-2))
    right=sum(volumes[t] for t in range(cut-2,cut+1))
    changes=[x for _,_,_,x,n,*_ in records if n>=2]
    return [fast,left,right,sum(x>0 for x in changes),sum(x<0 for x in changes),len(changes)]

def pulse(signals,pace,region):
    fast,left,right,up,down,total=signals
    volume=min(.7,max(-.7,math.log((right+50)/(left+50))))
    breadth=(up-down)/(total+20)
    weak=max(0,1-abs(region)/.05)
    # Only amplify a rebound when volume, participation and the 4-week
    # index all agree. The weakest input limits the boost to two log points.
    rebound=max(0,min(.8,2*volume,12*fast,2*breadth))
    accel=max(-.05,min(.05,fast-pace))
    tilt=.02*volume+.15*accel+breadth*(.02*(1-weak)+(.015 if fast>0 else 0))
    return weak,tilt+.025*weak*rebound

def refine(v,j,region,shift,signal,recent=0,offset=0,drift=0,last=0):
    short=min(.05,max(-.05,recent))
    if shift and shift>0:
        v+=.30*short
        if shift<=.25:
            keep=max((.4,.2,0)[j],min(1,1.25-12.5*abs(region)))
            if drift*region>0:v+=.25*keep*max(-.06,min(.06,drift))
        else:
            v-=.25*min(.08,max(0,region))
    elif j==1:
        weak,tilt=signal
        anchor=.7*offset+.2*short
        v+=tilt+.15*max(-.05,min(.05,last))+weak*(.35*anchor-.55*v)
    return min(.25,max(-.25,v))

def check_demand(previous,price,band,region,sale,rent,shift):
    """One-year correction from observations available at the forecast origin."""
    if not band or rent is None or shift is None or shift>0:return previous
    unit=price/band
    clamp=lambda x:max(0,min(1,x))
    # A rising deposit index by itself is weak evidence of buying demand.
    spread=max(-.04,min(.04,sale-rent))
    correction=spread*(.25 if spread<0 else .10)
    premium=max(0,tier_effect(price,band,region))
    correction-=.5*premium*clamp(-sale/.01)*clamp((800-unit)/300)
    # A lower policy rate does not imply a jump. Only modulate an existing
    # upswing, smoothly, and cap its extra effect at three log points.
    impulse=.03*max(-1,min(1,math.log(unit/1000)))-.02*shift
    correction+=clamp((previous-.02)/.05)*max(-.03,min(.03,impulse))
    correction-=.01*shift*clamp((unit-650)/350)
    return max(-.25,min(.25,previous+correction))

def steady_turn(previous,price,band,region,sale,rent,shift,signals,drift):
    """Dampen fragile calls when few local pairs support a direction."""
    if not band or rent is None or shift is None or shift>0:return previous
    gate=lambda x:min(1,max(0,x))
    sparse=gate((45-signals[5])/20)
    gap=max(-.04,min(.04,sale-rent))
    # Falling rents alone cannot establish sale strength. Conversely avoid
    # penalizing a rebound on a few local pairs solely because leases led.
    seed=previous-.10*max(0,gap)*gate(-sale/.01)
    balanced=seed-.25*min(0,gap)*sparse
    change=balanced-.1*gate(1-abs(balanced)/.03)*max(-.06,min(.06,drift))
    caution=max(.6*gate((.005-region)/.012),.5*sparse)
    change*=1-caution*gate(1-abs(balanced)/.04)
    # Preserve the lease warning if deposits are climbing but the recent
    # sale index still has not turned. Blend rather than switching abruptly.
    warning=gate(rent/.02)*gate(1-signals[0]/.01)
    anchor=seed-.1*gate(1-abs(seed)/.03)*max(-.06,min(.06,drift))
    change+=warning*(anchor-change)
    # Capped unit-price interaction, attenuated in slower markets.
    change+=.023*gate((price/band-950)/550)*(.4+.6*gate((region+.02)/.04))
    return max(-.25,min(.25,change))

def tightening_demand(previous,price,band,sale,rent,shift,signals):
    """Use only signals present in both historical tightening cycles."""
    if not shift or shift<=0 or rent is None or not band:return previous
    fast,left,right=signals[:3]
    acceleration=min(.05,max(-.05,fast-sale))
    spread=min(.04,max(-.04,sale-rent))
    volume=min(.7,max(-.7,math.log((right+50)/(left+50))))
    correction=.30*acceleration+.10*spread+.01*volume
    if shift<=.25:
        # No price-level premium for strong trends or larger rate changes.
        tier=min(1,max(-1,math.log(price/band/450)))
        correction+=.01*tier*max(0,1-abs(previous)/.06)
    return min(.25,max(-.25,previous+correction))

def tightening_turn(previous,price,band,sale,pace,shift,signals):
    """Recent momentum and the share of rising complexes during rate hikes."""
    if not band or not shift or shift<=0:return previous
    fast,_,_,up,down,total=signals
    breadth=min(.45,max(-.45,(up-down)/(total+20)))
    strength=min(1,max(0,(previous-.015)/.05))
    # Smaller weight on breadth if an upswing is already priced in.
    turn=.012*breadth*(1-.7*strength)
    turn+=.10*min(.05,max(-.05,fast-pace))
    turn+=.30*min(1,(shift-.25)/.5 if shift>.25 else 0)*min(.03,max(-.03,fast-sale))
    turn-=.01*strength*min(1,max(-1,math.log(price/band/450)))
    return min(.25,max(-.25,previous+turn))

def demand_evidence(previous,price,band,sale,rent,shift,signals,drift):
    """Calibrate marginal and strong moves separately with origin-only inputs."""
    if not band or rent is None or shift is None or shift>0:return previous
    gate=lambda x:min(1,max(0,x))
    unit=price/band
    _,left,right,_,_,total=signals
    liquid=gate((left+right-800)/700)
    # A liquid but sideways market is weak evidence for a rise; temper
    # extrapolation of unusually large preceding six-month changes.
    balance=.015*gate((unit-900)/400)-.10*min(.06,max(-.06,drift))
    balance-=.003*gate(1-abs(sale)/.02)
    gap=gate((unit-400)/200)*gate(rent/.02)*gate((.005-sale)/.02)
    warning=.004*gap*gate((total-40)/20)
    marginal=gate(1-abs(previous)/.04)*(liquid*balance-warning)
    momentum=gate((previous-.035)/.03)*.012*min(1,max(-1,math.log(unit/900)))
    # Limit the extra contribution to a pre-existing moderate upswing.
    # It cannot start a rise and fades out as the prior reaches .08.
    premium=.02*gate((unit-1400)/500)*gate(previous/.025)*gate((.08-previous)/.04)
    return min(.25,max(-.25,previous+marginal+momentum+premium))

def hike_exposure(previous,price,band,region,recent,shift,fast,pace):
    """Smooth interaction with the price level, not a borrower's actual debt."""
    if not band or not shift or shift<=0:return previous
    gate=lambda x:min(1,max(0,x))
    pressure=gate((shift-.25)/.5)
    cost=.65*math.log(price/band/230)+.35*math.log(price/16500)
    # Capped at five log points. Attenuate in already weak areas.
    correction=-.05*pressure*gate((region+.03)/.05)*max(-1,min(1,cost))
    evidence=.40*max(-.025,min(.025,fast-pace))+.20*max(-.04,min(.04,recent-.04))
    correction+=(1-pressure)*gate((previous-.02)/.04)*evidence
    return min(.25,max(-.25,previous+correction))

def market_confirmation(previous,price,band,sale,rent,shift,signals,drift):
    """Use volume and breadth together. Inputs end at the forecast origin."""
    if not band or rent is None or shift is None:return previous
    _,left,right,up,down,total=signals
    volume=math.log((right+50)/(left+50))
    breadth=(up-down)/(total+20)
    gate=lambda x:min(1,max(0,x))
    if shift>0:
        stress=gate((shift-.25)/.5)
        cost=.65*math.log(price/band/230)+.35*math.log(price/16500)
        # Do not extrapolate an isolated jump in turnover. Temper the
        # rebound if the prior half-year already had a large advance.
        support=gate(breadth/.25)*gate((.10-volume)/.30)*(1-.5*gate(drift/.08))
        heat=.20*max(-.05,min(.05,drift))*gate(previous/.04)
        risk=.025*gate(cost)*gate((.005-previous)/.025)
        delta=stress*(gate(-cost)*(.05*support-heat)-risk)
    else:
        # Lagging index and firmer deposits only confirm a turn if
        # gains are spread across comparable apartment sizes.
        rebound=gate(breadth/.20)*gate((breadth-.05)/.15)*gate(rent/.015)
        rebound*=gate(-sale/.005)*gate((.25-volume)/.10)
        thin=gate(-rent/.01)*gate(-breadth/.20)*gate((80-total)/30)*gate(-volume/.15)
        delta=.035*rebound*gate(1-abs(previous)/.04)-.003*thin*gate((.02-abs(previous))/.01)
    return max(-.25,min(.25,previous+delta))

def balance_forecast(previous,price,band,region,sale,rent,shift,signals,pace,recent,offset,n):
    """Annual estimate only. No district identifier or later sales enter the rule."""
    if not band or shift is None or rent is None:return previous
    fast,left,right,up,down,total=signals
    gate=lambda v:max(0,min(1,v))
    bound=lambda v,cap:max(-cap,min(cap,v))
    if shift>0:
        # A second confirmation during tightening must not create a rise
        # from a flat forecast, or rely on a single sale in either quarter.
        cost=.65*math.log(price/band/230)+.35*math.log(price/16500)
        flow=math.log((right+50)/(left+50))
        support=gate((.10-flow)/.30)*gate((.03-fast)/.025)*gate(region/.025)
        extra=.06*gate(-cost)*gate(previous/.03)*gate((shift-.25)/.5)*support*gate((n-1)/3)
    else:
        small=gate((80-total)/40)
        # In a thin, declining market, damp short moves if neither side
        # dominates. Avoid inferring a market direction from very few pairs.
        balance=gate(1-abs((up-down)/(total+20))/.15)
        quiet=small*balance*gate((total-35)/10)*gate(-sale/.005)
        noise=-.75*quiet*(.30*bound(recent,.03)+bound(previous,.025))
        # When prices cool while leases strengthen, consult the observed
        # distribution around the median, not the lease index alone.
        cooling=.25*small*gate((pace-fast)/.01)*gate(rent/.02)*bound(offset,.02)
        # Limit the price-tier adjustment in active, sideways markets to
        # one log percentage point. All three adjustments fade by 5%.
        active=gate((total-150)/100)*gate(1-abs(region)/.02)
        tier=.02*active*bound(math.log(price/band/500),.5)
        extra=(noise+cooling+tier)*gate(1-abs(previous)/.05)
    return bound(previous+extra,.25)

def model(records,region,shift,pace,sale,signals,rent=None):
    scale=min(1,max(.15,abs(region)/.02))
    signal=pulse(signals,pace,region)
    for i,b,price,x,n,recent,offset,drift,last,floors in records:
        weight=.35*n/(n+5)
        own=weight*(clip(2*x)-region)
        move=.6*min(.08,max(-.08,recent))*n/(n+2)
        legacy=[scale*(g*region+move) for g in PERSIST[:2]]+[PERSIST[2]*region+LOCAL[2]*own]
        previous=calibrate(legacy,region,recent,offset,drift)
        control=[stabilize(v,j,region,shift,pace,sale,recent,offset) for j,v in enumerate(previous)]
        updated=[refine(v,j,region,shift,signal,recent,offset,drift,last) for j,v in enumerate(control)]
        # Replay the preceding model on identical trades. Tightening
        # archives lack transaction types, so both versions use floors.
        if floors[1] is not None and not (shift and shift>0):
            control[1]=min(.25,max(-.25,updated[1]+floors[1]+tier_effect(price,b,region)))
            control[1]=check_demand(control[1],price,b,region,sale,rent,shift)
            control[1]=steady_turn(control[1],price,b,region,sale,rent,shift,signals,drift)
            updated[1]=demand_evidence(control[1],price,b,sale,rent,shift,signals,drift)
        else:
            updated[1]=min(.25,updated[1]+floors[0])
            if shift and shift>0 and rent is not None:
                control[1]=tightening_demand(updated[1],price,b,sale,rent,shift,signals)
                control[1]=tightening_turn(control[1],price,b,sale,pace,shift,signals)
                updated[1]=hike_exposure(control[1],price,b,region,recent,shift,signals[0],pace)
        if floors[1] is not None or (shift and shift>0):
            control[1]=market_confirmation(updated[1],price,b,sale,rent,shift,signals,drift)
            updated[1]=balance_forecast(control[1],price,b,region,sale,rent,shift,signals,pace,recent,offset,n)
        yield i,b,price,x,n,updated,control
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
def comparison(values):
    # Matched absolute percentage errors; include ties only in the total.
    before,after,flat=[],[],[]
    reversal=overshoot=0
    for real,old,new in values:
        before.append(100*abs(math.expm1(old-real)))
        after.append(100*abs(math.expm1(new-real)))
        flat.append(100*abs(math.expm1(-real)))
        if before[-1]>flat[-1]+1e-9:
            if real*old<=0:reversal+=1
            else:overshoot+=1
    return [len(values),*[round(median(seq),3) if seq else None for seq in (before,after,flat)],reversal,overshoot]

def surge_review(values):
    # Retrospective diagnostic only. Never feed the realized subset back into a forecast.
    threshold=math.log(1.07)
    jumps=[v for v in values if v[0]>=threshold]
    # Use unrounded log changes in both arms, including the zero threshold.
    return dict(errors=comparison(jumps)[:4],actual=sum(v[0]>0 for v in values),
                rises=[sum(v[j]>0 for v in values) for j in (1,2)],
                wrong=[sum(v[j]>0 and v[0]<=0 for v in values) for j in (1,2)],
                flat=[sum(v[j]>=threshold and v[0]<=0 for v in values) for j in (1,2)],
                hits=[sum(v[j]>=threshold for v in jumps) for j in (1,2)],
                flags=[sum(v[j]>=threshold for v in values) for j in (1,2)])
def run(file,macro=None):
    import market_inputs as source
    rates=json.loads((Path(macro) if macro else source.BASE).read_text('utf8'))['rates']
    def rate_change(month):
        ym=int(month)
        then=ym-(6 if ym%100>6 else 94)
        a,b=source.rate_at(rates,ym),source.rate_at(rates,then)
        return a-b if a is not None and b is not None else None
    d=read('catalog');months=d['months']
    indexes=read_indexes(file,d)
    mapping={int(m):i+1 for i,m in enumerate(months)}
    reports={h:defaultdict(list) for h in H}
    parallel={h:defaultdict(list) for h in H}
    extra={h:[] for h in H}
    monthly=defaultdict(list)
    # Rank by observed inputs first. Count follow-up availability separately.
    rankcheck={h:[] for h in H}
    districts=defaultdict(list)
    for i,r in enumerate(d['names']):districts[r[0]].append((i,r[1]))
    pred={};features={};rank=[];seen=0;audit={}
    for code,apts in districts.items():
        data=read(code);prov,city=d['places'][code][:2]
        groups=[];future={};dates84={}
        volumes=defaultdict(int)
        for i,j in apts:
            sale,rent=data[j]
            bb=defaultdict(list)
            for day,area,price,floor,direct in sale:
                bb[int(area)].append((mapping[day//100],price,floor,direct))
                volumes[mapping[day//100]]+=1
            for band,items in bb.items():
                if len(items)<3:continue
                groups.append((i,band,items))
                future[i,band]=items
                if band==84:dates84[i]=[r[0] for r in sale if int(r[1])==84]
            for t,items in enumerate([sale,rent]):
                rank.extend(rank_rows(i,t,items,months))
        local={h:defaultdict(list) for h in H}
        attempts={h:0 for h in H}
        history=[]
        yearly={}
        for cut in [*range(6,31),36]:
            change=indexes(prov,city,months[cut-1])
            signals,peer,n=trend(groups,cut)
            region=region_signal(peer,change)
            inputs=region,rate_change(months[cut-1]),change[4],change[0],activity(signals,volumes,cut,change[5]),change[1]
            # Check the locked formula at the intermediate monthly origins.
            # They overlap the main sample and are not a prospective test.
            if cut%3:
                for i,b,base,x,count,logs,legacy in model(signals,*inputs):
                    for h,v,old in zip(H,logs,legacy):
                        if cut+h>36:continue
                        obs=[p for m,p,_,_ in future[i,b] if cut+h-6<m<=cut+h]
                        if len(obs)>=3:
                            result=(math.log(median(obs)/base),old,v)
                            extra[h].append(result)
                            if h==12:monthly[months[cut-1]].append(result)
                continue
            # Recreate each apartment's old estimates on demand, using the same
            # district input and no transactions after this cutoff.
            history.append([months[cut-1],*inputs])
            if cut==36:
                features[code]=[bp(change[0]),bp(change[1]),*change[2:4],None if peer==None else bp(peer),n]
            boards=defaultdict(list)
            matched=[]
            for i,b,base,x,count,logs,legacy in model(signals,*inputs):
                if cut==36:
                    pred.setdefault(i,{})[b]=[bp(x),count,*[bp(v) for v in logs]]
                    seen+=1
                    continue
                for h,v,old in zip(H,logs,legacy):
                    if cut+h>36:continue
                    attempts[h]+=1
                    obs=[p for m,p,_,_ in future[i,b] if cut+h-6<m<=cut+h]
                    if b==84:
                        past=[m for m,p,_,_ in future[i,b] if cut-6<m<=cut]
                        last=max(day for day in dates84[i] if day//100<=int(months[cut-1]))
                        boards[h].append((bp(v),len(past),last,-i,median(obs)/base-1 if len(obs)>=3 else None))
                    if len(obs)<3:continue
                    truth=math.log(median(obs)/base)
                    if h==12:
                        matched.append((truth,old,v))
                        monthly[months[cut-1]].append((truth,old,v))
                    parallel[h][code].append((truth,old,v))
                    reports[h][months[cut-1]].append((truth-v,truth))
                    local[h][months[cut-1]].append((truth-v,truth))
            if matched:
                yearly[months[cut-1]]=[len(matched),*[round(median(100*math.expm1(x) for x in seq),2)
                                         for seq in zip(*matched)],*comparison(matched)[1:4]]
            for h,entries in boards.items():
                if len(entries)<10:continue
                realized=[r[-1] for r in entries if r[-1] is not None]
                if len(realized)<10:continue
                ref=median(realized)
                top=sorted(entries,reverse=True)[:len(entries)//5]
                rankcheck[h].extend((None if r[-1] is None else r[-1]-ref) for r in top)
        audit[code]={'history':history,'yearly':yearly,'by':{h:audit_summary(local[h],attempts[h]) for h in H},
                     'comparison':{h:comparison(parallel[h][code]) for h in H}}
    results={}
    for h,segments in reports.items():
        flat=[q for chunk in segments.values() for q in chunk]
        results[h]={'all':evaluate(flat),'cuts':{k:evaluate(v) for k,v in sorted(segments.items())}}
        eligible=[k for k,x in audit.items() if x['by'][h][0]>=200 and x['by'][h][5]>=3]
        def failed(k,version):
            obs=parallel[h][k]
            return round(median(abs(math.exp(q[version]-q[0])-1)*100 for q in obs),2)>=audit[k]['by'][h][2]
        weak=[k for k in eligible if failed(k,1)]
        remaining=[k for k in eligible if audit[k]['by'][h][1]>=audit[k]['by'][h][2]]
        results[h].update(comparison=comparison([q for seq in parallel[h].values() for q in seq]),
                          weak=comparison([q for k in weak for q in parallel[h][k]]),extra=comparison(extra[h]),
                          eligible=len(eligible),prior=weak,remaining=remaining)
        available=[x for x in rankcheck[h] if x is not None]
        if h==12:
            pooled=[v for seq in monthly.values() for v in seq]
            results[h].update(monthly={m:comparison(v)[:4] for m,v in sorted(monthly.items())},
                              pooled=comparison(pooled)[:4],surge=surge_review(pooled))
        results[h]['top84']=[len(rankcheck[h]),len(available),sum(x>0 for x in available),round(100*median(available),2)]
        # A fixed sensitivity, not an estimated causal coefficient. Count
        # rising and falling origins, not just the repeated apartment records.
        changes={m:rate_change(m) for m in segments}
        errors=[100*abs(math.expm1(-e-.01*changes[m])) for m,arr in segments.items()
                if changes[m] is not None for e,_ in arr]
        results[h]['rateTest']=[len(errors),round(median(errors),3) if errors else None,
            sum(v>0 for v in changes.values() if v is not None),sum(v<0 for v in changes.values() if v is not None)]
        print('Horizon',h,results[h]['rateTest'],results[h]['comparison'],'secondary',results[h]['extra'],
              'weak',len(weak),len(remaining),results[h]['weak'],flush=True)
    report={'end':months[-1],'rank':rank,'features':features,'pred':pred,'eval':results,'count':seen,'sites':len(pred),'audit':audit}
    encoded=base64.b64encode(gzip.compress(json.dumps(report,ensure_ascii=False,separators=(',',':'),allow_nan=False).encode(),compresslevel=6,mtime=0)).decode()
    (HOME/'stats.js').write_text("initStats('"+encoded+"');\n",encoding='utf-8')
    print('Rows',len(rank),'forecasts',seen,'complexes',len(pred),'bytes',len(encoded),flush=True)
if __name__=='__main__':
    run(*sys.argv[1:])
