"""Optional direct MOLIT import of the most recent completed months.
Only reads the secret from the process environment. Raw credentials and URLs
are not logged. Missing regions are retried separately. Never publish an unvalidated snapshot.
"""
import os, re, csv, io, json, urllib.parse, urllib.request, time, datetime
import http.client, urllib.error, threading
from concurrent.futures import ThreadPoolExecutor
from zipfile import ZipFile, ZIP_DEFLATED
from xml.etree import ElementTree as ET

TABLES={
    'molit':('RTMSDataSvcAptTradeDev','sggCd umdNm aptNm aptSeq excluUseAr dealAmount dealYear dealMonth dealDay floor buildYear cdealType cdealDay dealingGbn rgstDate jibun'),
    'rent':('RTMSDataSvcAptRent','sggCd umdNm aptNm aptSeq excluUseAr deposit monthlyRent dealYear dealMonth dealDay floor buildYear contractType jibun')
}
def month_list(day):
    base=day.year*12+day.month-1
    return [f'{v//12:04}{v%12+1:02}' for v in range(base-36,base)]
def parse(raw,table,month):
    if b'<!DOCTYPE' in raw.upper():raise ValueError('Unexpected XML')
    root=ET.fromstring(raw)
    if (root.findtext('.//resultCode') or '').strip() not in ('00','000','0000','0'):raise ValueError('MOLIT rejected request')
    total=int(root.findtext('.//totalCount'))
    items=[]
    names=TABLES[table][1].split()
    for item in root.findall('.//items/item'):
        row={field:(item.findtext(field) or '').strip() for field in names}
        if row['dealYear']+row['dealMonth'].zfill(2)!=month:raise ValueError('Unexpected contract month')
        if not all(row[k] for k in ['aptNm','excluUseAr','dealDay',names[5]]):raise ValueError('Missing transaction fields')
        if table=='rent' and not row['monthlyRent']:raise ValueError('Missing monthly rent')
        items.append([row[k] for k in names])
    if total<0 or (total>0 and not items):raise ValueError('Missing response records')
    return total,items
class MolitUnavailable(RuntimeError):
    pass

class ServiceDenied(MolitUnavailable):
    pass

_gate=threading.Lock()
_last=0.0
def pace():
    global _last
    with _gate:
        delay=.155-(time.monotonic()-_last)
        if delay>0:time.sleep(delay)
        _last=time.monotonic()

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

def request_page(path,table,code,month,page):
    # Use the runner's default HTTPS configuration. Never log a query or raw body.
    for attempt in range(2):
        pace()
        status='connection'
        try:
            req=urllib.request.Request('https://apis.data.go.kr'+path,headers={'User-Agent':'Boda-Data-Refresh/1.0'})
            with urllib.request.build_opener(NoRedirect).open(req,timeout=12) as response:
                raw=response.read(12000000)
            status='invalid XML or API response'
            error=re.search(rb'<(?:resultCode|returnReasonCode)>([0-9]{1,4})<',raw[:3000])
            if error and int(error[1]):status='service code '+error[1].decode()
            result=parse(raw,table,month)
            time.sleep(.15)
            return result
        except urllib.error.HTTPError as e:
            status=f'HTTP {e.code}'
        except urllib.error.URLError as e:
            status=type(e.reason).__name__
        except (OSError,http.client.HTTPException) as e:
            status=type(e).__name__
        except (ValueError,TypeError,ET.ParseError):
            pass
        if status in ('HTTP 401','HTTP 403','HTTP 404','HTTP 429','service code 22','service code 30'):
            raise ServiceDenied('MOLIT rejected '+table+' '+status) from None
        if not attempt:time.sleep(1)
    raise MolitUnavailable(f'MOLIT {table} {code} {month} page {page}: {status}') from None
def pull(table,code,month):
    api,fields=TABLES[table]
    key=urllib.parse.unquote(os.environ['MOLIT_KEY'].strip())
    result=[];count=None;page=1
    while count is None or len(result)<count:
        params=urllib.parse.urlencode(dict(serviceKey=key,LAWD_CD=code,DEAL_YMD=month,pageNo=page,numOfRows=1000))
        n,rows=request_page(f'/1613000/{api}/get{api}?{params}',table,code,month,page)
        if count is not None and n!=count:raise MolitUnavailable('Total changed between pages')
        count=n;result.extend(rows);page+=1
        if len(result)>count or page>60:raise MolitUnavailable('Page mismatch')
    file=io.StringIO()
    w=csv.writer(file);w.writerow(fields.split());w.writerows(result)
    return file.getvalue().encode(),len(result)
def supplement(source,target,include_current=False):
    today=datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9))).date()
    months=month_list(today)
    with ZipFile(source) as mirror,ZipFile(target,'w',compression=ZIP_DEFLATED) as dest:
        base=mirror.namelist()[0]
        assert base.endswith('/')
        dest.writestr(base,b'')
        core=json.loads(mirror.read(base+'docs/data/core.json'))
        codes=sorted({n.split('/')[-1][:5] for n in mirror.namelist() if re.fullmatch(re.escape(base)+r'input/molit/\d{5}_\d{6}\.csv',n)})
        if not 250<=len(codes)<=300:raise ValueError('Review area code list')
        old=core['meta']['months']
        if months[-4] not in old:raise ValueError('Historical data missing. Refresh source archive.')
        for n in mirror.namelist():
            rel=n[len(base):]
            if rel.startswith('input/molit/') or rel.startswith('input/rent/'):
                if rel.endswith('.csv') and rel[-10:-4] in months[:-3]:dest.writestr(n,mirror.read(n))
            elif rel in ('input/sgg_codes.tsv','input/osm/osm_admin.json','input/osm/osm_apts.csv') or re.fullmatch(r'docs/data/apt/\d{5}\.json',rel):
                dest.writestr(n,mirror.read(n))
        # Confirm both subscriptions before starting nationwide requests.
        probes={}
        for table in TABLES:
            for code in codes[:4]:
                try:
                    probes[table,code,months[-1]]=pull(table,code,months[-1])
                    break
                except ServiceDenied:raise
                except MolitUnavailable:continue
            else:raise MolitUnavailable(f'MOLIT {table} connection failed at preflight')
        print('MOLIT checked both services',months[-1],flush=True)
        periods=([today.strftime('%Y%m')] if include_current else [])+list(reversed(months[-3:]))
        missing=[(table,code,month) for month in periods for code in codes for table in TABLES]
        counts={(table,month):0 for month in periods for table in TABLES}
        stop=threading.Event()
        def fetch(key):
            if stop.is_set():return
            if key in probes:return probes[key]
            try:return pull(*key)
            except ServiceDenied:
                stop.set()
                raise
            except MolitUnavailable:return
        def filename(task):
            table,code,month=task
            return f'{base}input/{table}/{code}_{month}.csv'
        with ThreadPoolExecutor(max_workers=10) as pool:
            for cycle in range(5):
                failed=[]
                if cycle:
                    print('Retrying',len(missing),'missing MOLIT region/month queries',flush=True)
                    time.sleep(3*cycle)
                for j,(task,result) in enumerate(zip(missing,pool.map(fetch,missing))):
                    table,code,month=task
                    if result is None:
                        failed.append(task)
                    else:
                        buf,n=result
                        dest.writestr(filename(task),buf)
                        counts[table,month]+=n
                    if (j+1)%256==0:
                        print('MOLIT pass',cycle+1,'checked',j+1,'of',len(missing),'pending',len(failed),flush=True)
                    if len(failed)>100:
                        stop.set()
                        raise MolitUnavailable('MOLIT widespread connection errors')
                missing=failed
                if not missing:break
        if len(missing)>10:raise MolitUnavailable('MOLIT regional coverage too low')
        excluded=set()
        substituted=[]
        for task in missing:
            table,code,month=task
            if month in months:
                if filename(task) not in mirror.NameToInfo:
                    raise MolitUnavailable('No verified source for '+code+' '+month)
                dest.writestr(filename(task),mirror.read(filename(task)))
                substituted.append([table,code,month])
            else:excluded.add(code)
        for (table,month),count in counts.items():
            if month in months and count<1000:raise MolitUnavailable('Unexpected national coverage')
            print('MOLIT',table,month,count,flush=True)
        print('MOLIT substituted',substituted,'current month gaps',sorted(excluded),flush=True)
        dest.writestr(base+'coverage.json',json.dumps({'excluded':sorted(excluded)}))
        core['meta'].update(months=months,built=str(today),official=months[-3:],substituted=substituted)
        dest.writestr(base+'docs/data/core.json',json.dumps(core,ensure_ascii=False))
