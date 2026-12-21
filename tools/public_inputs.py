"""Retrieve public city park coordinates and MO(L)IT unsold housing statistics."""
import json,urllib.request as url, urllib.parse as query,re,sys
from pathlib import Path
from openpyxl import load_workbook
def parks():
    base='https://www.data.go.kr/download/'
    desc=json.load(url.urlopen(base+'columList.json?pk=15012890&ext=csv',timeout=60))
    params={k:desc['tableVO'][k] for k in ['colNmList','svcTableNm']}
    n=int(desc['totalCount'])
    assert 5000<n<80000
    rows={}
    for page in range(1,(n+9999)//10000+1):
        params.update(totalCount=n,perPage=10000,page=page)
        path=base+'standard.json?publicDataPk=15012890&'+query.urlencode(params,doseq=True)
        for row in json.load(url.urlopen(path,timeout=90)):
            try:y,x=float(row['LATITUDE']),float(row['LONGITUDE'])
            except (TypeError,ValueError):continue
            if 33<y<39 and 124<x<132:rows[row['MANAGE_NO']]=[row['PARK_NM'],round(y,6),round(x,6)]
    assert len(rows)>n*.7
    print('parks',len(rows),flush=True)
    return list(rows.values())
def housing(folder):
    base='https://stat.molit.go.kr/portal/'
    page=url.urlopen(base+'cate/statMetaView.do?hFormId=5328&hRsId=32',timeout=60).read().decode('utf8')
    fn=re.search(r"downFile\('(미분양주택현황\(\d{4}년\d+월말\)_통계누리.xlsx)','([^']+)'",page)
    path=base+'common/downLoadFile.do?'+query.urlencode(dict(oFileName=fn[1],rFileName=fn[2],midpath='/stat_file/'))
    with url.urlopen(path,timeout=90) as source:(folder/'unsold.xlsx').write_bytes(source.read(18000000))
    print(fn[1])
    month,data=unsold(folder/'unsold.xlsx')
    return [month,[[*key,value] for key,value in data.items()]]
def publish(folder, reused):
    from auxiliary import update
    update('parks',parks,reused)
    update('unsold',lambda: housing(folder),reused)
def unsold(path):
    book=load_workbook(path,data_only=True,read_only=True)
    rows=list(next(s for s in book if '시군구별' in s.title).values)
    def norm(x):return str(x).replace(' ','').strip()
    finished={(norm(r[0]),norm(r[1])):r[2] for r in next(s for s in book if '공사완료후' in s.title).values if isinstance(r[2],(float,int))}
    col=max(i for i,x in enumerate(rows[2]) if x is not None)
    y,m=re.search(r"(\d\d)\.(\d+)",str(rows[2][col])).groups()
    out={}
    for r in rows[3:]:
        if not isinstance(r[col],(int,float)):continue
        key=norm(r[0]),norm(r[1])
        out[key]=[r[col],r[col-1],finished.get(key)]
    assert len(out)>150
    return '20'+y+m.zfill(2),out
if __name__=='__main__':publish(Path(sys.argv[1]),[])
