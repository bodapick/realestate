"""Optional direct MOLIT import of the most recent completed months.
Only reads the secret from the process environment. Raw credentials and URLs
are not logged. Any API or schema failure aborts before the pages deploy step.
"""
import os, re, csv, io, json, urllib.parse, urllib.request, time, datetime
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
def pull(table,code,month):
    api,fields=TABLES[table]
    key=urllib.parse.unquote(os.environ['MOLIT_KEY'].strip())
    result=[];count=None;page=1
    while count is None or len(result)<count:
        params=urllib.parse.urlencode(dict(serviceKey=key,LAWD_CD=code,DEAL_YMD=month,pageNo=page,numOfRows=1000))
        url=f'https://apis.data.go.kr/1613000/{api}/get{api}?{params}'
        try:
            with urllib.request.urlopen(url,timeout=35) as f:raw=f.read(12_000_000)
            n,rows=parse(raw,table,month)
            if count is not None and n!=count:raise ValueError('Total changed')
            count=n;result.extend(rows);page+=1
            if len(result)>count or page>60:raise ValueError('Page mismatch')
        except Exception:
            raise RuntimeError(f'MOLIT import failed at {table} {code} {month}, page {page}. Check both API subscriptions, quota and service availability.') from None
        time.sleep(.13)
    file=io.StringIO()
    w=csv.writer(file);w.writerow(fields.split());w.writerows(result)
    return file.getvalue().encode(),len(result)
def supplement(source,target):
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
        for table in TABLES:
            for month in months[-3:]:
                count=0
                for code in codes:
                    buf,n=pull(table,code,month)
                    dest.writestr(f'{base}input/{table}/{code}_{month}.csv',buf)
                    count+=n
                if count<1000:raise ValueError('Suspicious national coverage. Review data.')
                print('MOLIT',table,month,count,flush=True)
        core['meta'].update(months=months,built=str(today),official=months[-3:])
        dest.writestr(base+'docs/data/core.json',json.dumps(core,ensure_ascii=False))
