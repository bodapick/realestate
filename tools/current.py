"""Merge a separate provisional feed, without leaking a partial month into forecasts."""
import sys,json,gzip,zipfile,base64,csv,io,datetime,re,os
from pathlib import Path
from collections import defaultdict,Counter
from itertools import chain
from rank_rows import rank_rows
DATA=Path(__file__).resolve().parents[1]/'site'/'data'
def read(n):
    return json.loads(gzip.decompress(base64.b64decode((DATA/(n+'.js')).read_text('utf8').split("'")[-2])))
def write(n,fn,d):
    enc=base64.b64encode(gzip.compress(json.dumps(d,ensure_ascii=False,separators=(',',':'),allow_nan=False).encode(),mtime=0,compresslevel=6)).decode()
    (DATA/(n+'.js')).write_text(fn+"('"+enc+"');\n",encoding='utf8')
def clean(t):
    return re.sub(r'[^가-힣a-z0-9]','',str(t).lower())

def write_rolling(d):
    # Keep partial months out of the forecast, valuation and comparison inputs.
    feed=d.get('feed')
    rows=[]
    if feed:
        window=d['months']+feed['months']
        bycode=defaultdict(list)
        for i,a in enumerate(d['names']):
            if a[0] not in feed['skipped']:bycode[a[0]].append((i,a[1]))
        for code,ids in bycode.items():
            block=read(code)
            for i,j in ids:
                fresh=feed['data'].get(str(i),[[],[]])
                for t,closed in enumerate(block[j]):
                    rows.extend(rank_rows(i,t,chain(fresh[t],closed),window))
    write('rolling','initRolling',dict(asof=feed and feed['asof'],end=d['months'][-1],rank=rows))
def official_rows(code,month,archive=None):
    from molit import pull
    for t,k in enumerate(['molit','rent']):
        if archive is None:raw,_=pull(k,code,month)
        else:raw=archive.read(archive.namelist()[0]+f'input/{k}/{code}_{month}.csv')
        for r in csv.DictReader(io.StringIO(raw.decode())):
            if t and int(r['monthlyRent'].replace(',','')):continue
            if not t and (r['cdealType'] or r['cdealDay']):continue
            flag={'신규':1,'갱신':2}.get(r['contractType'],0) if t else int(r['dealingGbn']=='직거래')
            yield r['aptSeq'],r['umdNm'],r['jibun'],r['aptNm'],t,[int(month)*100+int(r['dealDay']),round(float(r['excluUseAr']),4),int(r['deposit' if t else 'dealAmount'].replace(',','')),int(r['floor'] or 0),flag]
def run(file):
    d=read('catalog')
    old=d['months'][-1]
    m=int(old[4:])%12+1
    start=f'{int(old[:4])+int(m==1)}{m:02d}'
    archive=zipfile.ZipFile(file) if Path(file).name=='official.zip' else None
    key=file=='api' or archive is not None
    if key:
        now=datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9))).strftime('%Y-%m-%d %H:%M')
        origin='국토부 API'
    else:
        z=zipfile.ZipFile(file)
        root=z.namelist()[0]
        now=json.loads(z.read(root+'index.json'))['updated']
        origin=root.rstrip('/').split('-')[-1]
    end=now[:7].replace('-','')
    if end<start:
        if end!=old:raise ValueError('Current feed lags the closed months')
        d.pop('feed',None);write('catalog','initCatalog',d);return
    if (int(end[:4])-int(start[:4]))*12+int(end[4:])-m>1:raise ValueError('Too many missing months')
    if key:assert start==end
    months=[start] if start==end else [start,end]
    skipped=json.loads(archive.read(archive.namelist()[0]+'coverage.json'))['excluded'] if archive and archive.namelist()[0]+'coverage.json' in archive.NameToInfo else []
    def public_rows(code):
        path=root+'details/'+code+'.json'
        block=json.loads(z.read(path)) if path in z.NameToInfo else {}
        if 'keys' not in block:
            skipped.append(code);return
        assert len(block['keys'])==len(block['groups'])
        for (dong,lot,name,*_),groups in zip(block['keys'],block['groups']):
            for g in groups:
                if g['t'] not in ['매매','전세']:continue
                t=int(g['t']=='전세')
                for dt,fl,price,rent,*extra in g['r']:
                    if dt[:7].replace('-','') not in months or rent:continue
                    flag=int(not t and bool(extra) and len(extra[0])>2 and str(extra[0][2]).endswith('직'))
                    yield '',dong,lot,name,t,[int(dt.replace('-','')),float(g['a']),int(price),int(fl or 0),flag]
    direct={a[2]:i for i,a in enumerate(d['names'])}
    lookup=defaultdict(list);place=defaultdict(list)
    for i,a in enumerate(d['names']):
        trip=(a[0],clean(a[4]),clean(a[3]))
        lookup[trip+(clean(a[5]),)].append(i)
        place[trip].append(i)
    extra=defaultdict(lambda:[[],[]]);count=[0,0];miss=[0,0];regions=set()
    def rows_by_code():
        if not key:
            for code in d['places']:yield code,public_rows(code)
            return
        if archive is not None:
            for code in d['places']:
                if code not in skipped:yield code,official_rows(code,end,archive)
            return
        from concurrent.futures import ThreadPoolExecutor
        with ThreadPoolExecutor(max_workers=5) as pool:
            yield from zip(d['places'],pool.map(lambda code:list(official_rows(code,end)),d['places']))
    for code,rows in rows_by_code():
        for uid,dong,lot,name,t,row in rows:
            idx=direct.get(uid)
            if idx is None:
                trip=(code,clean(dong),clean(name))
                ids=lookup.get(trip+(clean(lot),)) or place.get(trip,[])
                if len(ids)==1 and (not lot or not d['names'][ids[0]][5] or clean(lot)==clean(d['names'][ids[0]][5])):idx=ids[0]
            if idx is None or not (row[1]>0 and row[2]>0):
                miss[t]+=1;continue
            extra[idx][t].append(row);count[t]+=1;regions.add(code)
    for groups in extra.values():
        for group in groups:group.sort(key=lambda v:-v[0])
    if int(now[8:10])>=12 and sum(count)<1000:raise ValueError('Provisional data too sparse')
    # Remove the elapsed month(s) from the twelve-month display counts.
    bycode=defaultdict(list);expired={}
    for i,r in enumerate(d['names']):
        if r[0] not in skipped:bycode[r[0]].append((i,r[1]))
    for code,ids in bycode.items():
        block=read(code)
        for i,j in ids:
            pair=[dict(Counter(int(r[1]) for r in rows if int(d['months'][-12])<=r[0]//100<int(d['months'][-12+len(months)]))) for rows in block[j]]
            if any(pair):expired[i]=pair
    d['feed']=dict(expired=expired,asof=now,source=origin,months=months,skipped=skipped,count=count,miss=miss,regions=len(regions),data=extra)
    print('Provisional',now,months,origin,len(regions),count,'unmatched',miss)
    print('Check',extra.get(direct.get('41590-2063')))
    write('catalog','initCatalog',d)
if __name__=='__main__':
    run(sys.argv[1])
    write_rolling(read('catalog'))
