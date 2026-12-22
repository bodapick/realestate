"""Convert REB public file datasets to dated records and merge verified API batches."""
import base64,csv,gzip,json,sys,re,collections
from pathlib import Path
from current import read,write
from sources import integer
def convert(folder,api):
    def rows(c):return csv.DictReader(open(folder/f'{c}.csv',encoding='cp949',newline=''))
    feed=json.loads(gzip.decompress(base64.b64decode(api.read_text().split("'")[-2])))
    home=feed['home'];out={}
    for group,src,models,date in [('APT',15101046,15101047,'2025-11-28'),('Remndr',15128105,15128172,'2026-08-18'),('UrbtyOfctl',15128104,15128171,'2026-08-18')]:
        units=collections.defaultdict(list)
        def id(a):return group+'-'+a['공고번호']+'-'+a['주택관리번호']
        for m in rows(models):
            kind=m.get('주택형') or m.get('모델타입') or ' '.join((m.get('전용면적(제곱미터)',''),m.get('타입','')))
            units[id(m)].append([kind.strip(),integer(m.get('일반공급세대수') or m.get('공급세대수')),integer(m.get('특별공급세대수')),integer(m.get('공급금액_분양최고금액') or m.get('공급금액'))])
        for a in rows(src):
            head=[a.get(k,'').strip() for k in '주택명 공급위치 모집공고일 특별공급접수시작일 특별공급접수종료일 청약접수시작일 청약접수종료일 당첨자발표일 계약시작일 계약종료일 입주예정월 모집공고홈페이지주소'.split()]
            def days(n):return sorted(set(v for k,v in a.items() if str(n)+'순위접수' in k and re.fullmatch(r'\d{4}-\d\d-\d\d',v)))
            out[id(a)]=dict(id=a['주택관리번호'],no=a['공고번호'],group=group,head=head,first=days(1),second=days(2),units=units[id(a)],total=integer(a['공급규모']),kind=a.get('분양구분코드명') or a.get('주택상세구분코드명') or a.get('주택구분코드명'),archive=date)
        home.setdefault('coverage',{}).setdefault(group,{})['archive']=date
    for k,v in home['rows'].items():
        g=v.setdefault('group','APT');no=v.setdefault('no',k)
        new=g+'-'+no+'-'+v['id']
        out[new]=v
    home['rows']=out
    print(collections.Counter(a['group'] for a in out.values()),home['coverage'])
    write('linked','initLinked',feed)
if __name__=='__main__':convert(Path(sys.argv[1]),Path(sys.argv[2]))
