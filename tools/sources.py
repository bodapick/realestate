"""Public data integrations. Build-time only. Never print request URLs, response bodies or service keys."""
import os, json, datetime as dt, urllib.request,urllib.parse,urllib.error,re,time,sys
from pathlib import Path
from current import read,write
from concurrent.futures import ThreadPoolExecutor
from collections import defaultdict
KST=dt.timezone(dt.timedelta(hours=9))
today=dt.datetime.now(KST).date()
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):return None
failures=defaultdict(int)
def query(url,params):
    if failures[url]>=5 or time.monotonic()>deadline:return None
    key=urllib.parse.unquote(os.environ.get('MOLIT_KEY','').strip())
    bus=url.endswith('getBusRoute')
    for attempt in range(1 if bus else 2):
        try:
            req=urllib.request.Request(url+'?'+urllib.parse.urlencode(dict(params,serviceKey=key)),headers={'User-Agent':'Bodapick-Map/2'})
            with urllib.request.build_opener(NoRedirect).open(req,timeout=15 if bus else 10) as res:
                data=json.loads(res.read(6000000))
                return data
        except Exception as err:
            if bus or attempt or isinstance(err,urllib.error.HTTPError) and err.code in (401,403,429):
                failures[url]+=1
                if failures[url]==1:print('Source request',url.rsplit('/',1)[-1],type(err).__name__,getattr(err,'code',''),type(getattr(err,'reason',None)).__name__,flush=True)
                return None
            time.sleep(.6)
def integer(v):
    try:return int(str(v or 0).replace(',','').strip())
    except ValueError:return 0
base='https://api.odcloud.kr/api/ApplyhomeInfoDetailSvc/v1/getAPTLttotPblanc'
def homes(cache):
    since=str(today-dt.timedelta(days=180))
    rows=[]
    for page in range(1,6):
        data=query(base+'Detail',{'page':page,'perPage':500,'cond[RCRIT_PBLANC_DE::GTE]':since})
        if not data or 'data' not in data:return
        rows+=data['data']
        if len(data['data'])<500:break
    if not rows:return
    print("Notices fetched",len(rows),flush=True)
    def fetch(a):
        k=str(a['HOUSE_MANAGE_NO']);number=str(a['PBLANC_NO'])
        head=[a.get(f) or '' for f in 'HOUSE_NM HSSPLY_ADRES RCRIT_PBLANC_DE SPSPLY_RCEPT_BGNDE SPSPLY_RCEPT_ENDDE RCEPT_BGNDE RCEPT_ENDDE PRZWNER_PRESNATN_DE CNTRCT_CNCLS_BGNDE CNTRCT_CNCLS_ENDDE MVN_PREARNGE_YM PBLANC_URL'.split()]
        def dates(n):
            return sorted(set(v for key,v in a.items() if key.startswith('GNRL_RNK'+n+'_') and 'RCPTDE' in key and v and re.match(r'^\d{4}-',str(v))))
        old=cache.get('rows',{}).get(number,{})
        m=old.get('units',[])
        if not m or old.get('head')!=head or (number.isdigit() and int(number)%7==today.weekday()):
            time.sleep(.28)
            models=query(base+'Mdl',{'page':1,'perPage':200,'cond[HOUSE_MANAGE_NO::EQ]':k})
            if models and models.get('data'):
                m=[[str(x.get('HOUSE_TY') or ''),integer(x.get('SUPLY_HSHLDCO')),integer(x.get('SPSPLY_HSHLDCO')),integer(x.get('LTTOT_TOP_AMOUNT'))] for x in models['data'] if str(x.get('PBLANC_NO') or number)==number]
        return number,dict(id=k,head=head,first=dates('1'),second=dates('2'),units=m,total=integer(a.get('TOT_SUPLY_HSHLDCO')),kind=a.get('RENT_SECD_NM') or '')
    with ThreadPoolExecutor(3) as pool:result=dict(pool.map(fetch,rows))
    print('ApplyHome notices',len(result),'with models',sum(bool(v['units']) for v in result.values()),flush=True)
    return dict(date=str(today),rows=result)
def bus_fields(raw):
    # The gateway can wrap the response in a service-specific envelope.
    found=[];total=0;status='';names=set()
    def visit(x):
        nonlocal total,status
        if isinstance(x,list):
            for v in x:visit(v)
        if not isinstance(x,dict):return
        names.update(k for k in x if re.fullmatch(r'[A-Za-z_]{2,30}',k))
        r={k.replace('_','').lower():v for k,v in x.items()}
        if 'message' in r and 'code' in r:
            code=str(r['code'])
            msg=str(r['message'])
            status=code if re.fullmatch('[a-zA-Z0-9_-]{1,9}',code) else 'other'
            hints=['SERVICE','KEY','AUTH','ACCESS','GATEWAY','TIMEOUT','DATABASE','ERROR','SERVER','VALID','PARAM','opr_ymd','oper_ymd','ctpv_cd','DATA','없','필수','요청','일자','코드','오류','장애','승인','인증','키','입력','처리','요청변수','SQL','형식','기간','조회','건수','결과','실패','연결']
            status+=' '+','.join(w for w in hints if w.lower() in msg.lower())
        if 'totalcount' in r:total=integer(r['totalcount'])
        if 'resultcode' in r:status=str(r['resultcode'])[:4]
        if 'rteno' in r or 'rtenm' in r or 'routeno' in r or 'routenm' in r:
            val=tuple(str(r.get(k) or r.get(k.replace('rte','route')) or '') for k in ('rteno','rtenm','dptresttnnm','arvlsttnnm'))
            if val[0] or val[1]:found.append(val)
        else:
            for v in x.values():visit(v)
    visit(raw)
    return found,total,status,','.join(sorted(names))[:350]
def routes(cache):
    endpoint='https://apis.data.go.kr/1613000/BusRoute/getBusRoute'
    def fetch(code):
        for lag in (7,30,90,180,360,1):
            day=(today-dt.timedelta(days=lag)).strftime('%Y%m%d')
            records=[]
            for page in range(1,29):
                raw=query(endpoint,dict(opr_ymd=day,ctpv_cd=code,dataType='JSON',pageNo=page,numOfRows=150))
                if not raw:return code,None
                data,total,status,fields=bus_fields(raw)
                if code=='41' and page==1:print('Regional response',day,len(data),total,status,fields,flush=True)
                if not data:break
                if page>1 and records[:len(data)]==data:return code,None
                records+=data
                if total and len(records)>=total or not total and len(data)<150:break
            if records and len(records)>=total:
                return code,[day,sorted(set(records))]
        return code,None
    regions='41 11 29 26 27 28 30 31 36 43 44 46 47 48 50 51 52'.split()
    with ThreadPoolExecutor(3) as pool:
        probe=list(pool.map(lambda p: query(endpoint,dict(opr_ymd=p[0],ctpv_cd=p[1],dataType='JSON',pageNo=1,numOfRows=10)), [('20250801','29'),((today-dt.timedelta(days=30)).strftime('%Y%m%d'),'41'),((today-dt.timedelta(days=7)).strftime('%Y%m%d'),'11')]))
    for idx,res in enumerate(probe):
        if res:
            vals,total,status,names=bus_fields(res)
            print('Bus sample',idx,'status',status,'count',total,'records',len(vals),'fields',names,flush=True)
    if any(probe) and all(not res or 'Error' in res for res in probe):
        return
    if not any(probe):
        time.sleep(2)
        res=query(endpoint,dict(pageNo=1,numOfRows=10,opr_ymd='20250801',ctpv_cd='29',dataType='JSON'))
        if not res:return
        vals,total,status,names=bus_fields(res)
        print('Bus sample retry',status,total,len(vals),names,flush=True)
        if 'Error' in res:return
    with ThreadPoolExecutor(4) as pool:fresh={k:v for k,v in pool.map(fetch,regions) if v}
    print('BusRoute regions',len(fresh),'routes',sum(len(v[1]) for v in fresh.values()),flush=True)
    if fresh:
        rows=dict(cache.get('rows',{}))
        for region,entry in fresh.items():
            if region not in rows or entry[0]>=rows[region][0]:rows[region]=entry
        return dict(date=str(today),rows=rows)
def run():
    p=Path('.public-inputs/linked.json')
    p.parent.mkdir(exist_ok=True)
    old=json.loads(p.read_text('utf8')) if p.exists() else read('linked')
    result={}
    global deadline
    for key,fn in [('bus',routes),('home',homes)]:
        deadline=time.monotonic()+110
        data=None
        if os.environ.get('MOLIT_KEY'):
            try:data=fn(old.get(key,{}))
            except Exception as ex:print('::warning::'+key+' import '+type(ex).__name__)
        if not data:print('::warning::'+key+' unavailable, retaining dated cache if present')
        result[key]=data or old.get(key,{'rows':{}})
    serialized=json.dumps(result,ensure_ascii=False)
    secret=urllib.parse.unquote(os.environ.get('MOLIT_KEY','').strip())
    if secret and secret in serialized:raise ValueError('Unexpected API content')
    p.write_text(serialized,encoding='utf8')
    write('linked','initLinked',result)
if __name__=='__main__':run()

