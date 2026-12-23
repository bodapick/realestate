"""Refresh public data while keeping the last complete snapshot on source errors."""
import base64
import datetime as dt
import gzip
import hashlib
import json
from pathlib import Path
import os
import re
import shutil
import tempfile
import zipfile
import current
import portal_files as portal

CACHE = Path(__file__).resolve().parents[1]/'.public-inputs'
DATA = current.DATA
BASELINE = Path(__file__).resolve().parent/'baseline'
TODAY = dt.datetime.now(dt.timezone(dt.timedelta(hours=9))).date()

def read(path):
    return json.loads(gzip.decompress(base64.b64decode(path.read_text('utf8').split("'")[-2])))

def log_error(label, error):
    print('::warning::'+label+' retained previous verified data ('+portal.problem(error)+')',flush=True)

def notice(code):
    item=portal.latest(code)
    if item.day>TODAY.isoformat():
        raise ValueError('Unpublished notice')
    # Write to this job's temporary directory, outside the cross-run cache.
    # The release compares the notice with the data actually shipped.
    folder=os.environ.get('BODA_NOTICE_DIR')
    if folder:
        path=Path(folder)/('notice-'+code+'.json')
        path.write_text(json.dumps([TODAY.isoformat(),item.day]),'utf8')
    return item

def cache_entry(cache, source, name):
    # Store only produced data. Source archives can be hundreds of MB each.
    cache.mkdir(parents=True,exist_ok=True)
    target = cache/name
    if not target.exists():
        shutil.copytree(source,target)
    (cache/'active').write_text(name,'utf8')
    for old in cache.iterdir():
        if (old.is_dir() and not old.is_symlink() and old.resolve().parent==cache.resolve()
            and re.fullmatch(r'[0-9-]+[a-f0-9]{16}',old.name) and old != target):
            shutil.rmtree(old)

def active(cache):
    key = cache/'active'
    if key.exists():
        name = key.read_text('utf8').strip()
        if re.fullmatch(r'[0-9-]+[a-f0-9]{16}',name) and (cache/name).is_dir():
            return cache/name

def archive_month(path):
    with zipfile.ZipFile(path) as z:
        files=[f for f in z.infolist() if f.filename.lower().endswith('.csv')]
        if len(files)<16 or sum(f.file_size for f in files)>4_500_000_000:
            raise ValueError('Incomplete SEMAS archive')
        months={re.search(r'(20\d{4})\.csv$',f.filename)[1] for f in files}
        if len(months)!=1:
            raise ValueError('Mixed periods')
        return months.pop()

def validate_stores(folder):
    stores=read(folder/'stores.js')
    period=stores['period']
    hist=read(folder/'history.js')
    address=json.load(gzip.open(folder/'address.json.gz'))
    if (period!=hist['after'] or period!=address['period'] or hist['before']>=period
        or not hist['events'] or not address['lots'] or not address['pairs']
        or stores['count']<1_000_000 or len(stores['counts'])!=15 or stores['counts'][7]<300_000):
        raise ValueError('Incomplete commerce snapshot')
    for tile,key in stores['tiles'].items():
        if not re.fullmatch('[0-9]+-[0-9]+',tile):
            raise ValueError('Invalid commerce tile')
        if hashlib.sha256((folder/'shops'/(tile+'.js')).read_bytes()).hexdigest()[:16]!=key:
            raise ValueError('Incomplete commerce tile')
    return stores

def build_stores(old, new, dest):
    import addresses, shops, history
    if archive_month(new)<=archive_month(old):
        raise ValueError('SEMAS release order')
    dest.mkdir(parents=True,exist_ok=True)
    shutil.copyfile(DATA/'catalog.js',dest/'catalog.js')
    try:
        current.DATA=shops.DATA=addresses.ROOT=dest
        shops.run(new)
        addresses.extract(new)
        history.run(old,new)
    finally:
        current.DATA=shops.DATA=DATA
        addresses.ROOT=BASELINE
        (dest/'catalog.js').unlink(missing_ok=True)
    return validate_stores(dest)

def install_stores(folder, info):
    for tile in info['tiles']:
        shutil.copyfile(folder/'shops'/(tile+'.js'), DATA/'shops'/(tile+'.js'))
    for file in ['history.js','stores.js']:
        shutil.copyfile(folder/file, DATA/file)
    shutil.copyfile(folder/'address.json.gz',BASELINE/'address.json.gz')

def update_stores():
    cache=CACHE/'semas'
    selected=active(cache)
    info=current.read('stores')
    if selected:
        try:
            stored=validate_stores(selected)
            if stored['period']>info['period']:
                info=stored
            else:
                selected=None
        except Exception as e:
            log_error('SEMAS cache',e)
            selected=None
    try:
        latest=notice(portal.SEMAS)
        month=latest.day[:7].replace('-','')
        print('SEMAS latest',latest.day,'available',info['period'],flush=True)
        if month>info['period']:
            prev=portal.previous(latest)
            with tempfile.TemporaryDirectory() as tmp:
                root=Path(tmp)
                for item,key in [(latest,'new'),(prev,'old')]:
                    portal.download(item,root/key)
                    if archive_month(root/key)!=item.day[:7].replace('-',''):
                        raise ValueError('Release does not match file')
                result=build_stores(root/'old',root/'new',root/'snapshot')
                if result['count']<info['count']*.85:
                    raise ValueError('SEMAS coverage dropped')
                cache_entry(cache,root/'snapshot',latest.key)
                selected,info=cache/latest.key,result
    except Exception as e:
        log_error('SEMAS',e)
    if selected:
        install_stores(selected,info)
    print('SEMAS effective period',info['period'],flush=True)

def rail_file(folder, net):
    part=net['parts']['rail']
    if not re.fullmatch(r'rail-[0-9a-f]{12}',part):
        raise ValueError('Invalid rail pointer')
    script=folder/'departures'/(part+'.js')
    blob=base64.b64decode(script.read_text('utf8').split("'")[-2])
    if 'rail-'+hashlib.sha256(blob).hexdigest()[:12]!=part or not gzip.decompress(blob):
        raise ValueError('Incomplete timetable')
    return script

def restore_rail(cache):
    old=active(cache)
    if not old:
        return
    net=read(old/'network.js')
    actual=current.read('network')
    def dates(n):
        result={}
        for r in n['routes']:
            key=r[0].split()[0]
            result[key]=max(result.get(key,''),r[6])
        return result
    saved=dates(net)
    if any(saved.get(k,'')<d for k,d in dates(actual).items()):
        return
    script=rail_file(old,net)
    shutil.copy2(script,DATA/'departures'/script.name)
    shutil.copy2(old/'network.js',DATA/'network.js')

def kric_date(html):
    value=re.search(r'수정일\s*</th>\s*<td[^>]*>\s*(20\d\d-\d\d-\d\d)',html)
    if not value or dt.date.fromisoformat(value[1])>TODAY:
        raise ValueError('KRIC publication date not found')
    return value[1]

def kric_files(folder):
    # Check the small release notices daily. Revalidate both source files at
    # least weekly even when the provider leaves the notice unchanged.
    folder.mkdir(parents=True,exist_ok=True)
    base='https://data.kric.go.kr/rips/'
    try:
        html=[portal.get(base+'M_01_01/detail.do?id='+k).decode('utf8') for k in ('900','32')]
        latest=[kric_date(doc) for doc in html]
    except Exception:
        latest=[]
    marker=folder/'checked.json'
    saved=json.loads(marker.read_text()) if marker.exists() else {}
    files=[folder/name for name in ('trains.xlsx','stations.xlsx')]
    if (not all(f.exists() for f in files) or latest and latest!=saved.get('dates')
        or (TODAY-dt.date.fromisoformat(saved.get('checked','2000-01-01'))).days>=7):
        content=[]
        for k in ('900','32'):
            data=portal.get(base+'dataset/download.file?type=filedata&id='+k+'&operation=1',limit=40_000_000)
            if not data.startswith(b'PK'):
                raise ValueError('Invalid KRIC workbook')
            content.append(data)
        return content, latest
    return [p.read_bytes() for p in files], None

def update_rail():
    import rail
    cache=CACHE/'rail-compiled'
    try:
        restore_rail(cache)
    except Exception as e:
        log_error('Rail cache',e)
    folder=CACHE/'kric'
    folder.mkdir(parents=True,exist_ok=True)
    try:
        try:
            workbooks,checked=kric_files(folder)
        except Exception as e:
            log_error('KRIC',e)
            workbooks=[(folder/name).read_bytes() for name in ('trains.xlsx','stations.xlsx')]
            checked=None
        metro_key=folder/'metro.json'
        raw=folder/'seoul.csv'
        saved=json.loads(metro_key.read_text()) if metro_key.exists() and raw.exists() else {}
        try:
            entry=notice(portal.METRO)
        except Exception as e:
            if not saved:
                raise
            entry=portal.Release(**saved)
            log_error('Seoul notice',e)
        if saved.get('day','')>entry.day:
            entry=portal.Release(**saved)
        with tempfile.TemporaryDirectory() as tmp:
            stage=Path(tmp)
            new_file=stage/'seoul.csv'
            if saved!=vars(entry):
                portal.download(entry,new_file)
                payload=new_file.read_bytes()
            else:
                payload=raw.read_bytes()
            print('Seoul Metro release',entry.day,flush=True)
            (stage/'departures').mkdir()
            shutil.copyfile(DATA/'network.js',stage/'network.js')
            try:
                current.DATA=rail.DATA=stage
                rail.load(*workbooks,(payload,entry.day))
            finally:
                current.DATA=rail.DATA=DATA
            result=read(stage/'network.js')
            part=result['parts']['rail']
            if result['railVersion']!=current.read('network')['railVersion']:
                rail_file(stage,result)
                output=stage/'compiled'
                (output/'departures').mkdir(parents=True)
                shutil.copyfile(stage/'network.js',output/'network.js')
                shutil.copyfile(stage/'departures'/(part+'.js'),output/'departures'/(part+'.js'))
                cache_entry(cache,output,entry.day+'-'+result['railVersion'][:16])
                restore_rail(cache)
            if checked is not None:
                for file,content in zip(['trains.xlsx','stations.xlsx'],workbooks):
                    (folder/file).write_bytes(content)
                (folder/'checked.json').write_text(json.dumps(dict(dates=checked,checked=TODAY.isoformat())))
            if new_file.exists():
                raw.write_bytes(payload)
                metro_key.write_text(json.dumps(vars(entry)))
            print('Effective rail trips',current.read('network')['railCount'],flush=True)
    except Exception as e:
        log_error('Rail',e)

def check_sources():
    """A snapshot push can check data.go.kr connectivity without replacing its verified inputs."""
    for label,code in [('SEMAS',portal.SEMAS),('Seoul Metro',portal.METRO)]:
        try:
            info=notice(code)
            print('Public release',label,info.day,flush=True)
        except Exception as e:
            log_error(label+' notice',e)

if __name__=='__main__':
    check_sources()
