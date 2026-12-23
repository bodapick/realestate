"""Public data integrations. Build-time only. Never print request URLs, response bodies or service keys."""
import os, json, datetime as dt, urllib.request,urllib.parse,urllib.error,re,time,sys
from pathlib import Path
from current import read,write
from supply_rescue import restore,iso
import unit_index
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
    for attempt in range(2):
        if time.monotonic()>deadline:return None
        try:
            req=urllib.request.Request(url+'?'+urllib.parse.urlencode(dict(params,serviceKey=key)),headers={'User-Agent':'Bodapick-Map/2'})
            with urllib.request.build_opener(NoRedirect).open(req,timeout=6 if tago else 10) as res:
                data=json.loads(res.read(6000000))
                if tago:failures[url]=0
                return data
        except Exception as err:
            if attempt or isinstance(err,urllib.error.HTTPError) and err.code in (401,403,429):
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
        # The ApplyHome collections use inconsistent date formats. Fetch entire pages.
        obj=query(url,params)
        if page==1 and obj and obj.get('totalCount')==0 and tail=='Detail':
            time.sleep(1)
            obj=query(url,params)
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
def refresh_plans():
    # Snapshot deployments have already verified transaction data. Only check
    # supply schedules here. The nightly full build reuses the notices below.
    global deadline
    deadline=time.monotonic()+155
    batches={}
    if os.environ.get('MOLIT_KEY'):
        try:
            for group in unit_index.GROUPS:
                rows=pages(group,'Detail')
                plans=pages(group,'Mdl') if rows else None
                if rows and plans:batches[group]=(rows,plans)
        except Exception as ex:print('::warning::Plan import',type(ex).__name__)
    unit_index.sync(batches)

def homes(cache,batches):
    prior=cache.get('rows',{})
    def process(group):
        old={k:v for k,v in prior.items() if v.get('group','APT')==group}
        def retained(reason):
            status=dict(cache.get('coverage',{}).get(group,{'date':cache.get('date')}))
            status.update(unavailable=reason,checked=str(today))
            return old,status
        rows=pages(group,'Detail')
        if not rows:
            print('::warning::Incomplete details',group,flush=True)
            return retained('empty' if rows==[] else 'incomplete')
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
                return retained('empty' if rows==[] else 'incomplete')
            head=[str(a.get(f) or '') for f in 'HOUSE_NM HSSPLY_ADRES RCRIT_PBLANC_DE SPSPLY_RCEPT_BGNDE SPSPLY_RCEPT_ENDDE RCEPT_BGNDE RCEPT_ENDDE PRZWNER_PRESNATN_DE CNTRCT_CNCLS_BGNDE CNTRCT_CNCLS_ENDDE MVN_PREARNGE_YM PBLANC_URL'.split()]
            head[5]=head[5] or a.get('SUBSCRPT_RCEPT_BGNDE') or ''
            head[6]=head[6] or a.get('SUBSCRPT_RCEPT_ENDDE') or ''
            head[2:10]=[iso(d) for d in head[2:10]]
            if not head[11] and k.isdigit() and no.isdigit() and group=='APT':
                head[11]='https://www.applyhome.co.kr/ai/aia/selectAPTLttotPblancDetail.do?houseManageNo='+k+'&pblancNo='+no
            def dates(n):
                return sorted(set(iso(v) for field,v in a.items() if field.startswith('GNRL_RNK'+n+'_') and 'RCPTDE' in field and iso(v)))
            m=byid.get((k,no)) or old.get(key,old.get(no,{})).get('units',[])
            result[key]=dict(id=k,no=no,group=group,head=head,first=dates('1'),second=dates('2'),units=m,total=integer(a.get('TOT_SUPLY_HSHLDCO')),kind=a.get('RENT_SECD_NM') or a.get('HOUSE_DTL_SECD_NM') or a.get('HOUSE_SECD_NM') or GROUPS[group])
        stats=dict(records=len(rows),date=str(today),units=len(units) if units!=None else None,matched=sum(bool(v['units']) for v in result.values()))
        if len(result)<len(old)*.85:
            print('::warning::Limited notice response, preserving archive',group,flush=True)
            stats['partial']=True
            stats['archive']=cache.get('coverage',{}).get(group,{}).get('archive')
            result={**old,**result}
        print('ApplyHome',group,stats,flush=True)
        if units and not stats.get("partial") and group in unit_index.GROUPS:batches[group]=(rows,units)
        return result,stats
    out={};coverage={}
    with ThreadPoolExecutor(3) as pool:
        for group,(rows,stats) in zip(GROUPS,pool.map(process,GROUPS)):
            out.update(rows);coverage[group]=stats
    if out:
        home=dict(date=max(v.get('date') or '' for v in coverage.values()),coverage=coverage,rows=out)
        try:restore(home)
        except Exception as ex:print('::warning::Supplement unavailable',type(ex).__name__)
        return home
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
    result={'bus':old.get('bus',{'rows':{}})}
    global deadline
    batches={}
    for key,fn in [('home',lambda cache:homes(cache,batches)),('tago',tago)]:
        deadline=time.monotonic()+(220 if key=='home' else (660 if os.environ.get('REFRESH')=='true' else 165) if key=='tago' else 85)
        data=None
        if os.environ.get('MOLIT_KEY'):
            try:data=fn(old.get(key,{}))
            except Exception as ex:print('::warning::'+key+' import '+type(ex).__name__)
        if not data:print('::warning::'+key+' unavailable, retaining dated cache if present')
        result[key]=data or old.get(key,{'rows':{}})
    unit_index.sync(batches)
    serialized=json.dumps(result,ensure_ascii=False)
    secret=urllib.parse.unquote(os.environ.get('MOLIT_KEY','').strip())
    if secret and secret in serialized:raise ValueError('Unexpected API content')
    p.write_text(serialized,encoding='utf8')
    write('linked','initLinked',result)
if __name__=='__main__':
    if '--plans' in sys.argv:refresh_plans()
    else:run()

