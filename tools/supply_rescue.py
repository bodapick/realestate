"""Fill holes only, using basic ApplyHome fields from the public notice archive."""
import datetime as dt
import re
import urllib.request
import json
from collections import defaultdict

ARCHIVE = 'https://raw.githubusercontent.com/cheongyak/cheongyak.github.io/HEAD/docs/archive/past.json'
LINK = re.compile(r'https://www\.applyhome\.co\.kr/ai/aia/selectAPT(RemndrLttotPblancDetailView|LttotPblancDetail)\.do\?houseManageNo=(\d{10})&pblancNo=(\d{10})')

def iso(v):
    raw = str(v or '').replace('-', '').strip()
    if not re.fullmatch(r'20\d{6}', raw):return ''
    try:return str(dt.date(int(raw[:4]), int(raw[4:6]), int(raw[6:])))
    except ValueError:return ''

def count(v):
    return v if isinstance(v,int) and 0 <= v <= 100000 else 0

def restore(home, payload=None):
    groups = home['coverage']
    need = {k for k in ('APT','Remndr') if groups.get(k,{}).get('partial') or groups.get(k,{}).get('unavailable')}
    if not need:return
    if payload is None:
        with urllib.request.urlopen(ARCHIVE,timeout=10) as reply:
            payload = json.loads(reply.read(8000000))
    date = iso(payload['meta']['built'])
    if not date or len(payload['items'])>20000:return
    extra = defaultdict(dict)
    rows = home['rows']
    present = {(r['group'],r['no']) for r in rows.values() if not r.get('mirror') or r['mirror']>=date}
    for item in payload['items']:
        if item.get('source')!='청약홈 분양정보 API':continue
        link = str(item.get('url') or '')
        parts = LINK.fullmatch(link)
        if not parts:continue
        method,code,no = parts.groups()
        group = 'Remndr' if method.startswith('Remndr') else 'APT'
        if group not in need or no!=str(item.get('notice_no')) or (group,no) in present:continue
        when,start,end,winner = (iso(item.get(k)) for k in ('notice','apply','apply_end','winner'))
        if not when or not start or not end or not when<=start<=end or when>date:continue
        name,address = (str(item.get(k) or '').strip()[:300] for k in ('name','address'))
        if not name or not address or re.search('[<>]',name+address):continue
        key = '-'.join((group,no,code))
        head = [name,address,when,'','',start,end,winner,'','','',link]
        r = extra[group].setdefault(key,dict(id=code,no=no,group=group,head=head,kind='아파트' if group=='APT' else '무순위',
               units=[],total=count(item.get('total_households')),first=[],second=[],mirror=date))
        # Only transfer numeric fields. Do not infer model prices or ranking dates.
        model = str(item.get('id') or '').removeprefix(no+'-')
        if not re.fullmatch(r'\d{1,3}(?:\.\d{1,5})?[A-Z0-9]{0,3}',model):continue
        price = item.get('price')
        won = round(price*10000) if isinstance(price,(float,int)) and 0<price<=1000 else 0
        line=[model,count(item.get('households')),count((item.get('special_units') or {}).get('total')),won]
        if not any(u[0]==model for u in r['units']):r['units'].append(line)
    for k in need:
        rows.update(extra[k])
        groups[k]['supplement']=sum(bool(v.get('mirror')) and v['group']==k for v in rows.values())
        groups[k]['checkedArchive']=date
        print('ApplyHome supplemental',k,groups[k]['supplement'],date)
