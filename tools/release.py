"""Build the Pages artifact with URLs tied to each file's contents."""
import base64
import gzip
import hashlib
import math
import os
from collections import defaultdict
import json
from pathlib import Path
import re
import shutil
import subprocess

ROOT = Path(__file__).resolve().parents[1]

def bus_cells(out):
    """One local download covers a 3 km radius, including cell boundaries."""
    source = (out / 'data/stops.js').read_text('utf-8').split("'")[-2]
    stops = json.loads(gzip.decompress(base64.b64decode(source)))
    cells = defaultdict(list)
    for index, (name, y, x, node) in enumerate(stops):
        for a in range(math.floor((y-.028)*4), math.floor((y+.028)*4)+1):
            for b in range(math.floor((x-.036)*4), math.floor((x+.036)*4)+1):
                cells[f'{a}-{b}'].append([name, y, x, node, index])
    folder = out / 'data' / 'bus'
    folder.mkdir(exist_ok=True)
    names = {}
    for k, rows in cells.items():
        raw = json.dumps(rows, ensure_ascii=False, separators=(',', ':')).encode()
        blob = base64.b64encode(gzip.compress(raw, compresslevel=6, mtime=0)).decode()
        stem = hashlib.sha256(k.encode()+b':'+raw).hexdigest()[:16]
        (folder / (stem+'.js')).write_bytes(f"arrivalCell('{k}','{blob}');".encode())
        names[k] = stem
    return names

def split_lines(out):
    # Keep bus routes out of the initial ApplyHome download.
    linked = out / 'data/linked.js'
    feed = json.loads(gzip.decompress(base64.b64decode(linked.read_text('utf-8').split("'")[-2])))
    directory = feed.pop('tago', {}) or {}
    feed['lineCounts'] = [sum(len(city[2]) for city in directory.get('cities', {}).values()),
                          len(directory.get('paths', {}))]
    def pack(path, callback, data):
        raw = json.dumps(data, ensure_ascii=False, separators=(',', ':')).encode()
        blob = base64.b64encode(gzip.compress(raw, compresslevel=6, mtime=0)).decode()
        path.write_text(f"{callback}('{blob}');\n", encoding='utf-8')
    pack(linked, 'initLinked', feed)
    pack(out / 'data/busLines.js', 'initBusLines', directory)

def decode(path):
    return json.loads(gzip.decompress(base64.b64decode(path.read_text('utf-8').split("'")[-2])))

def packed(data):
    raw = json.dumps(data, ensure_ascii=False, separators=(',', ':')).encode()
    return base64.b64encode(gzip.compress(raw, compresslevel=5, mtime=0)).decode()

def split_stores(source, folder, pairs):
    """Retain 0.02° cells. A Pages request covers 2x2 cells rather than 20x20."""
    folder.mkdir(exist_ok=True)
    tiles = {}
    directory = decode(source/'stores.js')
    counts = [0]*len(directory['types'])
    for parent in directory['tiles']:
        blocks = defaultdict(dict)
        for name, rows in decode(source/'shops'/(parent+'.js')).items():
            y, x = map(int, name.split('/'))
            key = f'{y//2}-{x//2}'
            blocks[key][name] = rows
            if name in pairs:
                blocks[key]['p'+name] = pairs[name]
            for row in rows:
                counts[row[2]] += 1
        for key, cells in blocks.items():
            if key in tiles:
                raise ValueError('Overlapping commerce tiles')
            content = f"loadStoreTile('{key}','{packed(cells)}');\n".encode()
            (folder/(key+'.js')).write_bytes(content)
            tiles[key] = hashlib.sha256(content).hexdigest()[:16]
    if counts != directory['counts']:
        raise ValueError('Lost commerce records')
    directory.update(tiles=tiles,scale=25)
    (folder.parent/'stores.js').write_bytes(f"loadStores('{packed(directory)}');\n".encode())
    print('Local store tiles',len(tiles),'outlets',sum(counts),flush=True)

def write_catalog(folder, catalog):
    # Keep the default map exact without shipping all provisional contracts.
    # Volume includes the sliding 12-month window. Valuations use complete months.
    feed=catalog.get('feed') or {}
    compact={k:v for k,v in catalog.items() if k not in ('names','feed')}
    # Apartment detail uses only the four-week change. Load the full map on demand.
    compact['idx']=[[*row[:3],row[3][-5:],row[4][-5:]] for row in catalog['idx']]
    if feed:compact['feed']={k:v for k,v in feed.items() if k not in ('data','expired')}
    cities=defaultdict(int)
    bands=defaultdict(dict)
    columns=[[] for _ in range(18)]
    # Inline the small portrait viewport so national downloads cannot block it.
    # Keep IDs stable so a tap before the national download ends can be replayed.
    focus=next((a for a in catalog['names'] if a[2]=='11710-6346'),None)
    front=[]
    last_y=last_x=0
    for i,a in enumerate(catalog['names']):
        code,n,key,name,town,lot,year,y,x,quality,sale,rent=a
        prov,city=catalog['places'][code][:2]
        cities[prov+' '+city.split(' ')[0]]+=sale[3] if sale else 0
        suffix=key.removeprefix(code+'-')
        if suffix.isdigit() and key==code+'-'+str(int(suffix)):key=int(suffix)
        lat,lon=round(y*1e6),round(x*1e6)
        if lat/1e6!=y or lon/1e6!=x:raise ValueError('Coordinate precision')
        row=[code,n,key,name,town,lot,year,lat-last_y,lon-last_x,quality]
        last_y,last_x=lat,lon
        adds=feed.get('data',{}).get(str(i),[[],[]])
        expired=feed.get('expired',{}).get(str(i),[{},{}])
        for t,entry in enumerate((sale,rent)):
            fresh=adds[t]
            counts={int(b):[-v] for b,v in expired[t].items()}
            for trade in fresh:
                b=math.floor(trade[1]+.00001)
                values=counts.setdefault(b,[0])
                if len(values)==1:values.extend(trade[:3])
                values[0]+=1
            for b,values in counts.items():bands[b][2*i+t]=values
            if fresh or entry:
                count=(entry[3] if entry else 0)+len(fresh)-sum(expired[t].values())
                day,size,price=(fresh[0] if fresh else entry)[:3]
                row.extend([day,size,price,count])
            else:row.extend([None]*4)
        # At z13, 540 CSS pixels span 0.0927 degrees of longitude.
        # Keep a margin for the rounded pixel origin on both sides.
        if focus and quality==1 and abs(y-focus[7])<=.04 and abs(x-focus[8])<=.048:
            front.append([i,*a[:10],row[10:14] if row[10] else None])
        for col,v in zip(columns,row,strict=True):col.append(v)
    # The public IDs are ordered by district. Store runs and key deltas
    # instead of repeating codes and decimal strings on 40,000 rows.
    from collections import Counter
    runs=[];exceptions=[];towns={};labels=columns[3]
    for i,(code,num,key,town) in enumerate(zip(columns[0],columns[1],columns[2],columns[4])):
        if not runs or code!=runs[-1][0] or num!=runs[-1][1]+runs[-1][2]:
            runs.append([code,num,0])
        runs[-1][2]+=1
        if isinstance(key,str):
            exceptions.append(key)
            columns[2][i]=-len(exceptions)
        columns[4][i]=towns.setdefault(town,len(towns))
    days=sorted({day for k in (10,14) for day in columns[k] if day},reverse=True)
    day_index={d:i+1 for i,d in enumerate(days)}
    freq=Counter(v for k in (11,15) for v in columns[k] if v is not None)
    sizes=[v for v,c in freq.most_common() if c>=5]
    size_index={v:i+1 for i,v in enumerate(sizes)}
    # Reserve zero in the rental size column for reuse of a matching
    # exact sale size. The lease day distinguishes it from an absent row.
    columns[15]=[None if r==s else r for r,s in zip(columns[15],columns[11])]
    # Encode ordinary numeric lots as positive integers, keeping all other
    # spellings (including leading zeroes) verbatim in a small table.
    lots=[]
    for i,lot in enumerate(columns[5]):
        if isinstance(lot,str) and re.fullmatch('[1-9][0-9]{0,6}',lot):
            columns[5][i]=int(lot)
        else:
            lots.append(lot)
            columns[5][i]=0
    binary=bytearray()
    for k in (2,4,5,6,7,8,9,10,11,12,13,14,15,16,17):
        if k==10:
            # The first seven encoded columns and names are independent of daily prices.
            locations=dict(runs=runs,exceptions=exceptions,labels=labels,towns=list(towns),otherLots=lots)
            header=json.dumps(locations,ensure_ascii=False,separators=(',',':')).encode()
            stable=gzip.compress(len(header).to_bytes(4,'little')+header+binary,compresslevel=9,mtime=0)
            (folder/'locations.bin').write_bytes(stable)
            compact['geoVersion']=hashlib.sha256(stable).hexdigest()[:16]
            binary=bytearray()
        prev=0
        for v in columns[k]:
            if v is None:n=0
            elif k==2:
                delta=v-prev
                n=2*delta if delta>=0 else -2*delta-1
                prev=v
            elif k in (4,5,9):n=v
            elif k==6:n=2*(v-2000)+1 if v>=2000 else 2*(2000-v)
            elif k in (10,14):n=day_index[v]
            elif k in (7,8):n=2*v if v>=0 else -2*v-1
            elif k in (11,15):
                n=size_index.get(v)
                if n is None:
                    n=round(v*10000)+len(sizes)+1
                    if (n-1-len(sizes))/10000!=v:raise ValueError('Area precision')
            elif k in (12,16):
                n=v//100+1 if v%100==0 and v<1_000_000 else 10001+v
            else:n=v+1
            if not isinstance(n,int) or n<0 or n>2**31-1:raise ValueError('Invalid integer')
            while n>=128:
                binary.append((n&127)|128)
                n>>=7
            binary.append(n)
    compact.update(annual=cities,tradeDays=days,sizes=sizes)
    raw=json.dumps(compact,ensure_ascii=False,separators=(',',':')).encode()
    data=len(raw).to_bytes(4,'little')+raw+binary
    keys={row[3] for row in front}
    front_data=dict(rows=front,months=compact['months'],feed=compact.get('feed'),
                    places={row[1]:compact['places'][row[1]] for row in front},
                    units=[compact['units'][0],{k:v for k,v in compact['units'][1].items() if k in keys}])
    prefix=json.dumps(front_data,ensure_ascii=False,separators=(',',':')).encode() if focus and focus[2] in keys else b''
    if len(prefix)>250000:prefix=b''
    header=bytes(4)+len(data).to_bytes(4,'little')
    (folder/'catalog.bin').write_bytes(gzip.compress(header+data,compresslevel=9,mtime=0))
    return bands,base64.b64encode(gzip.compress(prefix,compresslevel=9,mtime=0)).decode() if prefix else ''

def notice_status(shops,seoul):
    folder=os.environ.get('BODA_NOTICE_DIR')
    if not folder:return {}
    import portal_files as portal
    status={}
    for key,code,actual in [('shops',portal.SEMAS,shops),('seoul',portal.METRO,seoul)]:
        try:
            checked,published=json.loads((Path(folder)/('notice-'+code+'.json')).read_text('utf8'))
            release=published[:7].replace('-','') if key=='shops' else published
            status[key]=checked if release==actual else ('pending' if release>actual else 'unknown')
        except (OSError,ValueError,TypeError):
            status[key]='unknown'
        print('Published notice check',key,actual,status[key])
    return status

def local_summaries(src, out, versions):
    """Only send location evidence and preview inputs for the selected district."""
    folder = out / 'data'
    forces = decode(folder / 'forces.js')
    catalog, atlas, context, stats = (decode(folder / (k+'.js')) for k in ('catalog', 'atlas', 'context', 'stats'))
    context['scoreAudit'] = forces['scores']
    (folder / 'context.js').write_bytes(f"initContext('{packed(context)}');\n".encode())
    # Compact, optional sale and deposit indices share one amenity/rail table.
    from match_index import compile_matches
    packs=compile_matches(catalog,stats,atlas,context,decode(folder/'peers.js'),decode(folder/'rolling.js'))
    from ledger_index import load_ledger,attach,trusted
    units=(src/'unit-data.js').read_text('utf8').strip().split('=',1)[1].rstrip(';')
    catalog['units']=json.loads(units)
    period,ledger=load_ledger(catalog['units'][1])
    ledger=trusted(ledger,catalog['units'][1])
    catalog['units'][2]['ledger']=[len(ledger),period]
    attach(packs,catalog['names'],ledger)
    for key,values in packs.items():
        (folder/(key+'.js')).write_bytes(f"receiveFit('{key}','{packed(values)}');\n".encode())
    del packs
    # file:// and blocked binary fetches use the script fallback.
    (folder/'catalog.js').write_bytes(f"initCatalog('{packed(catalog)}');\n".encode())
    latest,versions['firstMap']=write_catalog(folder,catalog)
    borders=(src/'assets/korea.js').read_text('utf8').strip()
    shapes=json.loads(borders.removeprefix('const borders=').removesuffix(';'))
    weekly=packed([catalog['dates'],catalog['idx'],shapes])
    (folder/'series.js').write_bytes(f"initSeries('{weekly}');\n".encode())
    stats['latest']=latest
    (folder/'stats.js').write_bytes(f"initStats('{packed(stats)}');\n".encode())
    end = catalog['months'][-1]
    if any(db['end'] != end for db in (atlas, context, stats, forces)):
        raise ValueError('Mismatched snapshots')
    # Search doesn't need the national score inputs, store clusters or forecasts.
    search = {k: atlas[k] for k in ('stations', 'schools', 'primary')}
    search['points'] = [r[:6] for r in context['points'] if r[0] in ('사업장', '택지')]
    search['apply'] = {'rows': [r[:5] for r in atlas['apply']['rows']]}
    search['roads'] = []
    ranks = defaultdict(list)
    bands = defaultdict(list)
    # Opening one forecast also paints the surrounding map. Send only the
    # eligible sale bands, not the full price/lease ranking tables.
    outlook = {k: stats[k] for k in ('end','features','audit','eval','pred')}
    outlook['rows'] = []
    for i, t, band, day, exact, price, _, six, year in stats['rank']:
        if band >= 0:
            bands[band].append([i, t, day, exact, price, year[0] if year else 0, six[:2] if six and not t else None])
        if band >= 0 and six:
            ranks[i].append([t, band, day, six[:2]])
            if t == 0 and str(band) in stats['pred'].get(str(i), {}):
                outlook['rows'].append([i, band, day, six[0], six[1], year[0]])
    if len(outlook['rows']) != stats['count']:
        raise ValueError('Forecast bands lost while packing')
    blob = f"initOutlook('{packed(outlook)}');\n".encode()
    (folder / 'outlook.js').write_bytes(blob)
    versions['outlook'] = hashlib.sha256(blob).hexdigest()[:16]
    # Area links and ApplyHome price comparisons need only one size across the country.
    (folder / 'bands').mkdir(exist_ok=True)
    for band in sorted(bands.keys() | latest.keys()):
        asset = f'bands/{band}'
        payload=[bands[band],latest.get(band,{})]
        content = f"initBand({band},'{packed(payload)}');\n".encode()
        (folder / (asset+'.js')).write_bytes(content)
        versions[asset] = hashlib.sha256(content).hexdigest()[:16]
    districts = defaultdict(dict)
    peers = decode(folder/'peers.js')
    if peers['end'] != end:
        raise ValueError('Peer snapshot mismatch')
    employment = sorted(r['jobs'] for r in context['places'].values() if r['jobs'])
    for i, a in enumerate(catalog['names']):
        code, key = a[0], a[2]
        res, detail = atlas['residential'].get(key), atlas['detail'].get(key)
        search['roads'].append((res and res[2]) or (detail and detail[1]) or '')
        facts = atlas['facts'].get(key)
        primary, bus = (facts[:2] if facts else ([], None))
        nearby = context['nearby'].get(str(i))
        districts[code][i] = {
            'res': res, 'label': detail and detail[0], 'facts': facts,
            'primary': {k: atlas['primary'][k][:3] for k in primary if k in atlas['primary']},
            'bus': atlas['busInfo'].get(str(bus[1]), [''])[0] if bus else None,
            'near': [point[:2] if point else None for point in nearby] if nearby else None,
            'peers': peers['peers'].get(str(i)),
            'rank': ranks[i], 'pred': stats['pred'].get(str(i)),
        }
        if key in ledger:districts[code][i]['ledger']=ledger[key]
    economy = {k:v for k,v in forces.items() if k not in ('rows','links','other','milestones')}
    # The detail panel compares pooled off-quarter errors. Keep the full
    # per-month audit in the source, without repeating it in every district.
    for series in economy['regime']['rising'].values():
        series['monthCount']=len(series.pop('monthlyCuts'))
        series.pop('all',None)
        if 'byShift' in series:
            # Ship just the applicable rate cohort in the existing district file.
            changes={str(round(h[2]*100)) for a in stats['audit'].values()
                     if (h:=a['history'][-1])[2] is not None and h[2]>0}
            series['byShift']={k:v for k,v in series['byShift'].items() if k in changes}
    for code, rows in districts.items():
        # Carry only this district's score inputs and national percentile. The
        # same values are used by the full comparison and ranking screens.
        reg = context['places'][code]
        jobs = 100*employment.index(reg['jobs'])/len(employment) if reg['jobs'] else None
        rows['_market'] = {k:context[k] for k in ('nps','migration','unsold','supply','end')}
        rows['_market'].update(reg=reg, jobs=jobs, check=peers['check'], count=peers['count'])
        rows['_market']['economy'] = dict(economy, rows=forces['rows'].get(code, []),links=forces['links'].get(code, {}),
                                         other=forces['other'].get(code, []),milestones=forces['milestones'].get(code))
        fresh=(catalog.get('feed') or {}).get('data',{})
        rows['_fresh']={i:fresh[str(i)] for i in rows if str(i) in fresh}
        path = folder / (code+'.js')
        original = path.read_text('utf-8').rstrip()
        if not original.startswith(f"loadArea.bind(null,'{code}')(") or not original.endswith(');'):
            raise ValueError(code)
        path.write_bytes((original[:-2]+",'"+packed(rows)+"');\n").encode())
    (folder / 'lookup.js').write_bytes(f"initLookup('{packed(search)}');\n".encode())
    split_stores(src/'data', folder/'shops', atlas['pairs'])
    linked = folder / 'linked.js'
    feed = decode(linked)
    feed['apply'] = atlas['apply']
    linked.write_bytes(f"initLinked('{packed(feed)}');\n".encode())
    rail = decode(folder / 'network.js')
    rail_dates = sorted({r[6] for r in rail['routes'] if len(r) > 6 and r[6]})
    return dict(seoul=max(rail.get('seoulDates',{}).values(),default=''),rail=[rail_dates[0], rail_dates[-1]] if rail_dates else [],
                walk=decode(folder / 'footIndex.js')['period'],
                shops=atlas['period'], jobs=context['nps'], migration=context['migration'],
                supply=context['supply'], unsold=context['unsold'], notices=feed['home'].get('date'),
                count=len(feed['home']['rows']), lines=feed['lineCounts'])

def bundle(out, page, ext, pattern, tag):
    files = re.findall(pattern, page)
    if not files:
        raise ValueError('Empty ' + ext)
    sep = '\n;\n' if ext == 'js' else '\n'
    parts=[]
    for file in files:
        text=(out/file).read_text('utf-8')
        if file=='assets/leaflet.css':text=text.replace('url(images/','url(assets/images/')
        parts.append(text)
    data=sep.join(parts).encode()
    # Keep classic-script globals shared with the on-demand modules.
    binary=os.environ.get('BODA_ESBUILD')
    if binary:
        data=subprocess.check_output([binary,'--loader='+ext,'--minify','--charset=utf8',
                                      '--legal-comments=inline','--target=es2022'],input=data)
    (out / ('boda.bundle.'+ext)).write_bytes(data)
    page = re.sub(pattern, '', page, count=len(files)-1)
    return re.sub(pattern, tag, page)

def build(src, out):
    shutil.copytree(src, out, ignore=lambda path,names: {'shops'} if Path(path)==src/'data' else set())
    split_lines(out)
    versions = {}
    dates = local_summaries(src, out, versions)
    def version(name):
        return hashlib.sha256((out / name).read_bytes()).hexdigest()[:16]
    shards = {p.stem: version(p.relative_to(out)) for p in sorted((out / 'data').glob('?????.js'))
              if p.stem.isdigit()}
    if len(shards) < 250:
        raise ValueError('Missing data files')
    index = out / 'index.html'
    page = index.read_text('utf-8')
    preview=versions.pop('firstMap')
    shards.update(versions)
    dates['checked']=notice_status(dates['shops'],dates['seoul'])
    shards['dates'] = dates
    page=page.replace('<script src="unit-data.js"></script>','')
    page=page.replace('<script src="home-finder.js"></script>','')
    shutil.copyfile(src/'home-finder.js',out/'data/homeFinder.js')
    page=page.replace('<script src="assets/korea.js"></script>','')
    for key in ('lookup', 'series', 'forces', 'stats', 'rolling', 'atlas', 'peers', 'context', 'linked', 'noticePoints'):
        shards[key] = version('data/'+key+'.js')
        page = re.sub(r'<script src="data/'+key+r'\.js"[^>]*></script>', '', page)
    page = bundle(out, page, 'js', r'<script src="((?:assets/)?[\w-]+\.js)"></script>', '<script src="boda.bundle.js"></script>')
    page = bundle(out, page, 'css', r'<link rel="stylesheet" href="((?:assets/)?[\w-]+\.css)">', '<link rel="stylesheet" href="boda.bundle.css">')
    page = re.sub(r'<script src="data/catalog\.js"[^>]*></script>', '<script>openCatalog()</script>', page)
    shards['catalogBinary'] = version('data/catalog.bin')
    shards['locations'] = version('data/locations.bin')
    shards['locationHash'] = base64.b64encode(hashlib.sha256((out/'data/locations.bin').read_bytes()).digest()).decode()
    shards['catalog'] = version('data/catalog.js')
    page = re.sub(r'((?:src|href)=")([\w./-]+\.(?:css|js|svg))"',
                  lambda m: m[1]+m[2]+'?v='+version(m[2])+'"', page)
    for key in ('footIndex','network','busLines','homeFinder','fitPlaces','fitSale','fitRent'):
        shards[key] = version('data/'+key+'.js')
    shards['history'] = version('data/history.js')
    shards['busCells'] = bus_cells(out)
    shards['stops'] = version('data/stops.js')
    shards['stores'] = version('data/stores.js')
    # Keep ordinary files as a fallback, including direct offline use.
    css=(out/'boda.bundle.css').read_bytes()
    code=(out/'boda.bundle.js').read_bytes()
    shell=gzip.compress(len(css).to_bytes(4,'little')+css+code,compresslevel=9,mtime=0)
    shell=b"window.bodaApp('"+base64.b64encode(shell)+b"');"
    (out/'assets/app.js').write_bytes(shell)
    shards.update(code=version('boda.bundle.js'),styles=version('boda.bundle.css'),shell=version('assets/app.js'),
                  shellHash=base64.b64encode(hashlib.sha256(shell).digest()).decode())
    page=page.replace('<link rel="stylesheet" href="boda.bundle.css?v='+shards['styles']+'">','')
    page=page.replace('<script src="boda.bundle.js?v='+shards['code']+'"></script>','')
    page=page.replace('<script>openCatalog()</script>',f'<script>startBoda("{preview}")</script>')
    header='<style id="bootStyle">body>:not(#loading){visibility:hidden}#loading{position:fixed;inset:0;display:grid;place-items:center;font:15px system-ui;color:#333d62}</style>'
    header += '<script>window.bodaVersions='+json.dumps(shards, separators=(',',':'))+'</script>'
    header += '<script>'+ (src/'start.js').read_text('utf8') +'</script>'
    # Fetch the selected district in parallel with the catalog. No user-supplied URL.
    header += """<script>
    if(location.protocol.startsWith('http')){
      const v=window.bodaVersions;
      // Avoid competing with the high-priority shell on mobile. Fetch
      // coordinates immediately and overlap price transfer with rendering.
      // A deep link still starts all required data requests immediately.
      const startPrices=!location.hash&&innerWidth<=540?window.bodaShellReady:Promise.resolve();
      window.catalogRequest=startPrices.then(()=>fetch('data/catalog.bin?v='+v.catalogBinary,{priority:'high',cache:'force-cache'}))
        .then(r=>r.ok?r.body.pipeThrough(new DecompressionStream('gzip')):null).catch(()=>null);
      window.locationsRequest=fetch('data/locations.bin?v='+v.locations,{priority:location.hash?'high':'low',cache:'force-cache',integrity:'sha256-'+v.locationHash})
        .then(r=>r.ok?new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer():null).catch(()=>null);
    }
    {const v=window.bodaVersions,apt=new URLSearchParams(location.hash.slice(1)).get('apt')||'',code=apt.slice(0,5);
     if(/^[0-9]{5}$/.test(code)&&v[code]){
       const l=document.createElement('link');l.rel='preload';l.as='script';l.href='data/'+code+'.js?v='+v[code];document.head.append(l)
     }}
    </script>"""
    page = page.replace('</title>','</title>\n'+header)
    index.write_text(page, encoding='utf-8')

if __name__ == '__main__':
    build(ROOT / 'site', ROOT / 'dist')
