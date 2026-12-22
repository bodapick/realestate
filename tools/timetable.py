"""Build a compact, static weekday timetable from KTDB's GTFS export.
Routes are grouped by actual stop pattern. Preserve pickup/drop-off and times.
Usage: python tools/timetable.py path/to/GTFS_DataSet.zip
"""
import sys,zipfile,csv,io,collections,struct,functools,re
from current import write,DATA
import base64,gzip,hashlib
from pathlib import Path

@functools.cache
def seconds(s):
    a,b,c=map(int,s.split(b':'))
    return a*3600+b*60+c
def save(net,times):
    # Compact time differences, preserving arrival and departure to the second.
    parts=collections.defaultdict(bytearray)
    def put(out,n):
        while n>=128:
            out.append(n%128+128);n>>=7
        out.append(n)
    for route,(starts,patterns) in zip(net['routes'],times):
        loc=net['stops'][route[2][0]]
        key='rail' if route[1]==1 else str(loc[1]//35000)+'-'+str(loc[2]//35000)
        route.extend([key,len(parts[key])])
        out=parts[key]
        for start,pi in starts:
            tt,flags=patterns[pi]
            put(out,start)
            prev=0
            for i,flag in enumerate(flags):
                arr,dep=tt[i*2:i*2+2]
                assert arr>=prev and dep>=arr
                put(out,arr-prev);put(out,(dep-arr)*4+flag)
                prev=dep
    stamps={}
    target=DATA/'departures'
    target.mkdir(exist_ok=True)
    for k,b in parts.items():
        raw=gzip.compress(b,compresslevel=6,mtime=0)
        fname=k+'-'+hashlib.sha256(raw).hexdigest()[:12]
        (target/(fname+'.js')).write_text("initClocks('"+k+"','"+base64.b64encode(raw).decode()+"');\n",encoding='utf8')
        stamps[k]=fname
    net['parts']=stamps
    write('network','initNetwork',net)
    print('Shards',len(parts),'total bytes',sum(f.stat().st_size for f in target.glob('*.js')))
def build(archive):
    z=zipfile.ZipFile(archive)
    def rows(k):
        return csv.DictReader(io.TextIOWrapper(z.open(k+'.txt'),encoding='utf-8-sig'))
    routes={r['route_id']:[r['route_short_name'],int(r['route_type'])] for r in rows('routes') if r['route_type'] in ('0','1','5')}
    trips={r['trip_id'].encode():r['route_id'] for r in rows('trips') if r['route_id'] in routes}
    records=[]
    stops={}
    for r in rows('stops'):
        try:y,x=map(float,(r['stop_lat'],r['stop_lon']))
        except ValueError:continue
        if not(32<y<40 and 123<x<133):continue
        stops[r['stop_id'].encode()]=len(records)
        records.append([r['stop_name'],round(y*100000),round(x*100000),int(r['stop_id'].startswith('RS_'))])
    print('GTFS input',len(routes),len(trips),len(stops),flush=True)
    groups={}
    skip=collections.Counter()
    completed=set()
    def finish(t,arr):
        if t is None or t not in trips:return
        if t in completed:raise ValueError('GTFS should be sorted within trips')
        completed.add(t)
        if len(arr)<2:skip['short']+=1;return
        seq=sorted(arr)
        base=seq[0][2]
        if any(s<0 for _,s,*_ in seq):skip['location']+=1;return
        if any(d<a or (i and a<seq[i-1][3]) for i,(_,_,a,d,*_) in enumerate(seq)):
            skip['time']+=1;return
        key=(trips[t],tuple(r[1] for r in seq))
        ends=tuple(r[4] for r in seq)
        timetable=tuple(t-base for r in seq for t in r[2:4])
        m,v=groups.setdefault(key,({},[]))
        ix=m.setdefault((timetable,ends),len(m))
        v.append([base,ix])
    last=None;arr=[]
    with z.open('stop_times.txt') as f:
        next(f)
        for line in f:
            tid,a,d,st,order,on,off,_=line.split(b',')
            if last!=tid:
                finish(last,arr)
                arr=[];last=tid
            if tid in trips:arr.append((int(order),stops.get(st,-1),seconds(a),seconds(d),int(on!=b'0')+2*int(off!=b'0')))
    finish(last,arr)
    print('GTFS trips',len(completed),'omitted',skip,'routes',len(groups),'profiles',sum(len(m) for m,v in groups.values()),flush=True)
    if len(completed)<.98*len(trips) or not groups:raise ValueError('Check GTFS feed')
    routesOut=[];used=set();times=[]
    for (k,ids),(patterns,q) in groups.items():
        used.update(ids)
        routesOut.append(routes[k]+[ids,len(q)])
        times.append([sorted(q),[[list(tt),list(ends)] for tt,ends in patterns]])
    save(dict(stops=records,routes=routesOut,served=len(used),trips=sum(len(q) for q,_ in times),period='2023년 공개본'),times)
    print('Files',[(f.name,f.stat().st_size) for f in Path('site/data').glob('*.js') if f.stem in ('timetable','network')])
if __name__=='__main__':build(sys.argv[1])
