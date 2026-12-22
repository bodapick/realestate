"""Static TAGO route index. Cache verified cities separately and rotate stop-pattern updates."""
from concurrent.futures import ThreadPoolExecutor
import re,time
BASE='https://apis.data.go.kr/1613000/BusRouteInfoInqireService/'
def rows(obj):
    raw=(obj or {}).get('response') or {}
    if str(raw.get('header',{}).get('resultCode','')) not in ('00','0'):return [],0
    body=raw.get('body') or {}
    items=(body.get('items') or {}).get('item') or []
    if isinstance(items,dict):items=[items]
    return [{k.lower():str(v).strip() if v!=None else '' for k,v in item.items()} for item in items],int(body.get('totalCount') or len(items))
def collect(cache,query,today,maxdetails=360,city_seconds=92):
    date=str(today)
    start=time.monotonic()
    def get(name,**params):
        return rows(query(BASE+name,dict(_type='json',**params)))
    cities,total=get('getCtyCodeList')
    if not cities:
        print('::warning::TAGO city list unavailable, retaining previous dates',flush=True)
        return cache
    known={r['citycode']:r['cityname'] for r in cities if r.get('cityname') and r.get('citycode','').isdigit()}
    print('TAGO city codes',len(known),'expected',total,flush=True)
    previous=cache.get('cities',{})
    found=dict(previous)
    def priority(code):
        return (previous.get(code,[''])[0],0 if re.search('화성|수원|오산|용인|서울|성남|부산|대전|대구|인천|광주|제주',known[code]) else 1,code)
    def fetch(code):
        out={}
        if time.monotonic()-start>city_seconds:return code,None
        for page in range(1,26):
            data,count=get('getRouteNoList',cityCode=code,pageNo=page,numOfRows=500)
            if not data:return code,None
            if page==1:expected=count
            if expected!=count:return code,None
            for r in data:
                if not r.get('routeid') or r['routeid'] in out:return code,None
                out[r['routeid']]=[r.get(k,'') for k in ('routeno','routetp','startnodenm','endnodenm','startvehicletime','endvehicletime')]
            if len(out)>=count:break
        if len(out)!=expected or len(out)<len(previous.get(code,[0,0,{}])[2])*.8:return code,None
        return code,[date,known[code],out]
    with ThreadPoolExecutor(5) as pool:
        fresh={c:v for c,v in pool.map(fetch,sorted(known,key=priority)) if v}
    found.update(fresh)
    print('TAGO cities refreshed',len(fresh),'routes',sum(len(v[2]) for v in fresh.values()),'cities on file',len(found),flush=True)
    if not found:return cache
    old=cache.get('paths',{})
    keep={c+'-'+rid for c,(_,_,lines) in found.items() for rid in lines}
    paths={k:v for k,v in old.items() if k in keep}
    tasks=[(c,rid) for c,(_,_,lines) in found.items() for rid in lines]
    def order(item):
        c,rid=item
        name=found[c][1]
        code=found[c][2][rid][0]
        return (paths.get(c+'-'+rid,[''])[0],0 if code in ('720-3','35','301','56','M4449','H2') else 1,0 if re.search('화성|수원|오산',name) else 1,rid)
    def stops(item):
        c,rid=item
        data,count=get('getRouteAcctoThrghSttnList',cityCode=c,routeId=rid,pageNo=1,numOfRows=999)
        if len(data)<2 or len(data)!=count:return
        try:
            seq=[]
            for row in sorted(data,key=lambda r:int(r['nodeord'])):
                y,x=float(row['gpslati']),float(row['gpslong'])
                if not (32<y<40 and 123<x<133) or not row['nodenm']:return
                seq.append([row['nodenm'],round(y,6),round(x,6)])
            return c+'-'+rid,[date,seq]
        except (KeyError,ValueError):return
    with ThreadPoolExecutor(4) as pool:
        updated=dict(v for v in pool.map(stops,sorted(tasks,key=order)[:maxdetails]) if v)
    paths.update(updated)
    print('TAGO patterns refreshed',len(updated),'retained',len(paths),flush=True)
    return dict(date=date,cities=found,available=len(known),paths=paths)

