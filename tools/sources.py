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
    tago='/BusRouteInfoInqireService/' in url
    if failures[url]>=(15 if tago else 5) or time.monotonic()>deadline:return None
    key=urllib.parse.unquote(os.environ.get('MOLIT_KEY','').strip())
    bus=url.endswith('getBusRoute')
    for attempt in range(1 if bus else 2):
        if time.monotonic()>deadline:return None
        try:
            req=urllib.request.Request(url+'?'+urllib.parse.urlencode(dict(params,serviceKey=key)),headers={'User-Agent':'Bodapick-Map/2'})
            with urllib.request.build_opener(NoRedirect).open(req,timeout=15 if bus else 6 if tago else 10) as res:
                data=json.loads(res.read(6000000))
                if tago:failures[url]=0
                return data
        except Exception as err:
            if bus or attempt or isinstance(err,urllib.error.HTTPError) and err.code in (401,403,429):
                failures[url]+=1
                if isinstance(err,urllib.error.HTTPError) and err.code in (401,403,429):
                    print('Source status',url.rsplit('/',1)[-1],err.code,flush=True)
                    failures[url]=1000
                if failures[url]==1:print('Source request',url.rsplit('/',1)[-1],type(err).__name__,getattr(err,'code',''),type(getattr(err,'reason',None)).__name__,flush=True)
                return None
            time.sleep(.6)
def integer(v):
    try:return int(str(v or 0).replace(',','').strip())
    except ValueError:return 0
BASE='https://api.odcloud.kr/api/ApplyhomeInfoDetailSvc/v1/get'
GROUPS={'APT':'아파트','Remndr':'무순위·취소후재공급','OPT':'임의공급','UrbtyOfctl':'오피스텔·도시형 등','PblPvtRent':'공공지원 민간임대'}
def pages(kind,tail):
    url=BASE+kind+'LttotPblanc'+tail
    result=[]
    for page in range(1,301):
        params=dict(page=page,perPage=500)
        if tail=='Detail':
            if page==1:since='2000-01-01'
            if since:params['cond[RCRIT_PBLANC_DE::GTE]']=since
        obj=query(url,params)
        if tail=='Detail' and page==1 and obj and obj.get('totalCount')==0:
            time.sleep(1)
            for start in (None,str(today-dt.timedelta(days=180))):
                probe={'page':1,'perPage':500}
                if start:probe['cond[RCRIT_PBLANC_DE::GTE]']=start
                reply=query(url,probe)
                if reply and reply.get('data'):
                    since=start
                    if start:print('Only a limited date window available',kind,len(reply['data']),flush=True)
                    obj=reply
                    break
        if not obj or 'data' not in obj:return None
        total=int(obj.get('matchCount',obj['totalCount']))
        if page==1 or not obj['data']:print('Page',kind,tail,page,obj.get('totalCount'),obj.get('matchCount'),len(obj['data']),flush=True)
        batch=obj['data']
        if page==1:expected=total
        if total!=expected or not batch and total>0:return None
        result.extend(batch)
        if len(result)>=total:
            if len(result)==total:return result
            return None
        time.sleep(.12)
    return None
def homes(cache):
    prior=cache.get('rows',{})
    def process(group):
        old={k:v for k,v in prior.items() if v.get('group','APT')==group}
        rows=pages(group,'Detail')
        if not rows:
            print('::warning::Incomplete details',group,flush=True)
            return old,cache.get('coverage',{}).get(group,{'date':cache.get('date'),'records':len(old)})
        units=pages(group,'Mdl')
        byid=defaultdict(list)
        for m in units or []:
            k=(str(m.get('HOUSE_MANAGE_NO')),str(m.get('PBLANC_NO')))
            label=m.get('HOUSE_TY') or ' '.join(str(m.get(f) or '') for f in ('EXCLUSE_AR','TP')).strip()
            if group=='PblPvtRent':
                regular=integer(m.get('GNSPLY_HSHLDCO'))
                special=sum(integer(m.get(f)) for f in ['SPSPLY_YGMN_HSHLDCO','SPSPLY_NEW_MRRG_HSHLDCO','SPSPLY_AGED_HSHLDCO'])
                if regular+special==0:regular=integer(m.get('SUPLY_HSHLDCO'))
            else:
                regular=integer(m.get('SUPLY_HSHLDCO'))
                special=integer(m.get('SPSPLY_HSHLDCO'))
            byid[k].append([str(label),regular,special,integer(m.get('LTTOT_TOP_AMOUNT') or m.get('SUPLY_AMOUNT'))])
        result={}
        for a in rows:
            k=str(a['HOUSE_MANAGE_NO']);no=str(a['PBLANC_NO'])
            key=group+'-'+no+'-'+k
            if key in result:
                print('::warning::Inconsistent public notice pages',group,flush=True)
                return old,cache.get('coverage',{}).get(group,{'date':cache.get('date'),'records':len(old)})
            head=[str(a.get(f) or '') for f in 'HOUSE_NM HSSPLY_ADRES RCRIT_PBLANC_DE SPSPLY_RCEPT_BGNDE SPSPLY_RCEPT_ENDDE RCEPT_BGNDE RCEPT_ENDDE PRZWNER_PRESNATN_DE CNTRCT_CNCLS_BGNDE CNTRCT_CNCLS_ENDDE MVN_PREARNGE_YM PBLANC_URL'.split()]
            head[5]=head[5] or a.get('SUBSCRPT_RCEPT_BGNDE') or ''
            head[6]=head[6] or a.get('SUBSCRPT_RCEPT_ENDDE') or ''
            if not head[11] and k.isdigit() and no.isdigit() and group=='APT':
                head[11]='https://www.applyhome.co.kr/ai/aia/selectAPTLttotPblancDetail.do?houseManageNo='+k+'&pblancNo='+no
            def dates(n):
                return sorted(set(v for field,v in a.items() if field.startswith('GNRL_RNK'+n+'_') and 'RCPTDE' in field and re.match(r'^\d{4}-',str(v))))
            m=byid.get((k,no)) or old.get(key,old.get(no,{})).get('units',[])
            result[key]=dict(id=k,no=no,group=group,head=head,first=dates('1'),second=dates('2'),units=m,total=integer(a.get('TOT_SUPLY_HSHLDCO')),kind=a.get('RENT_SECD_NM') or a.get('HOUSE_DTL_SECD_NM') or a.get('HOUSE_SECD_NM') or GROUPS[group])
        stats=dict(records=len(rows),date=str(today),units=len(units) if units!=None else None,matched=sum(bool(v['units']) for v in result.values()))
        if len(result)<len(old)*.85:
            print('::warning::Limited notice response, preserving archive',group,flush=True)
            stats['partial']=True
            stats['archive']=cache.get('coverage',{}).get(group,{}).get('archive')
            result={**old,**result}
        print('ApplyHome',group,stats,flush=True)
        return result,stats
    out={};coverage={}
    with ThreadPoolExecutor(3) as pool:
        for group,(rows,stats) in zip(GROUPS,pool.map(process,GROUPS)):
            out.update(rows);coverage[group]=stats
    if out:return dict(date=max(v.get('date') or '' for v in coverage.values()),coverage=coverage,rows=out)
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
def tago(cache):
    from tago import collect
    return collect(cache,query,today,city_seconds=390 if os.environ.get('REFRESH')=='true' else 92)
def run():
    p=Path('.public-inputs/linked.json')
    p.parent.mkdir(exist_ok=True)
    old=read('linked')
    if p.exists():
        cached=json.loads(p.read_text('utf8'))
        if cached.get('bus',{}).get('rows'):old['bus']=cached['bus']
        if cached.get('tago',{}).get('cities'):
            before=old.get('tago',{})
            latest=cached['tago']
            for field in ('cities','paths'):
                merged=before.get(field,{}).copy()
                for code,row in latest.get(field,{}).items():
                    if code not in merged or merged[code][0]<=row[0]:merged[code]=row
                latest[field]=merged
            latest['paths']={key:v for key,v in latest['paths'].items() if key.split('-',1)[1] in latest['cities'][key.split('-',1)[0]][2]}
            old['tago']=latest
        if len(cached.get('home',{}).get('rows',{}))>=len(old['home']['rows']):old['home']=cached['home']
    result={}
    global deadline
    for key,fn in [('home',homes),('tago',tago),('bus',routes)]:
        deadline=time.monotonic()+(220 if key=='home' else (660 if os.environ.get('REFRESH')=='true' else 165) if key=='tago' else 85)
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

