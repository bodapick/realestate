"""One-off matched replay from older public archives. Only aggregates ship.
Run with apt-data ZIP and the historical REB weekly workbook, never on page loads.
"""
import datetime as dt,hashlib,json,math,sys,zipfile
from pathlib import Path
from collections import defaultdict
from statistics import median
from tempfile import TemporaryDirectory
from openpyxl import load_workbook
from auxiliary import TITLES,pack
from current import read
from insights import H,model,read_indexes,trend,region_signal,activity,surge_review
from market_inputs import BASE,rate_at

OUT=BASE.with_name('regime.json')
def number(s):return (int(s[:4])-2015)*12+int(s[4:6])
def label(m):return f'{2015+(m-1)//12}{(m-1)%12+1:02}'
def indexes(book,catalog):
    with TemporaryDirectory() as temp:
        wb=load_workbook(book,read_only=True,data_only=True)
        data={}
        for title in TITLES:
            sheet=list(wb[title].values)
            dates=[[r[0].date().isoformat(),*r[1:]] for r in sheet if isinstance(r[0],dt.datetime) and r[1]]
            data[title]=[[None],[None],[None]]+sorted(dates)
        wb.close()
        pack(Path(temp),'archive',data)
        return read_indexes(Path(temp)/'archive.json.gz',catalog)
def aggregate(values):
    return [len(values),*[round(median(col),3) for col in zip(*values)]]
def build(archive,book):
    rates=json.loads(BASE.read_text('utf8'))['rates']
    catalog=read('catalog')
    idx=indexes(book,catalog)
    # Earlier origins, including the 2021-23 rate increases. Only contracts
    # observed by the origin enter features. Outcomes use later 6-month windows.
    quarterly=[*range(number('201711'),number('201905')+1,3),*range(number('202011'),number('202311')+1,3)]
    cuts=[*range(number('201711'),number('201905')+1),*range(number('202011'),number('202311')+1)]
    shifts={c:rate_at(rates,label(c))-rate_at(rates,label(c-6)) for c in cuts}
    cuts=[c for c in cuts if c in quarterly or shifts[c]>0]
    events=[number(m) for m in ['202211','202303','202406']]
    samples={m:[] for m in events}
    audit={h:defaultdict(list) for h in H}
    annual=defaultdict(list)
    with zipfile.ZipFile(archive) as z:
        root=z.namelist()[0]
        codes=set()
        for r in json.loads(z.read(root+'index.json'))['regions']:
            code=r['code']
            if code not in catalog['places'] or r['years']<6:continue
            series=json.loads(z.read(root+'details/'+code+'.json'))['groups']
            data=defaultdict(list)
            volumes=defaultdict(int)
            for i,groups in enumerate(series):
                for g in groups:
                    if g['t']!='매매':continue
                    for day,floor,price,rent,*_ in g['r']:
                        if '2016-12'<=day<'2025-12' and price and not rent:
                            mo=number(day.replace('-',''))
                            data[i,int(g['a'])].append((mo,price,floor))
                            volumes[mo]+=1
            groups=[(i,b,v) for (i,b),v in data.items() if len(v)>=3]
            for _,_,v in groups:
                for m in events:
                    left=[p for day,p,_ in v if m-3<=day<m]
                    right=[p for day,p,_ in v if m<day<=m+3]
                    if min(len(left),len(right))>=3:samples[m].append(100*(median(right)/median(left)-1))
            for cut in cuts:
                signal,peer,_=trend(groups,cut)
                change=idx(*catalog['places'][code][:2],label(cut))
                region=region_signal(peer,change)
                signals=activity(signal,volumes,cut,change[5])
                for i,b,base,x,n,pred,old in model(signal,region,shifts[cut],change[4],change[0],signals,change[1]):
                    for h,before,after in zip(H,old,pred):
                        obs=[p for day,p,_ in data[i,b] if cut+h-6<day<=cut+h]
                        if len(obs)<3:continue
                        truth=math.log(median(obs)/base)
                        audit[h][cut].append(tuple(100*abs(math.expm1(t-truth)) for t in (before,after,0)))
                        if shifts[cut]>0:
                            codes.add(code)
                            if h==12:annual[cut].append((truth,before,after))
    result={'revision':root.strip('/'),'book':hashlib.sha256(Path(book).read_bytes()).hexdigest(),
            'areas':len(codes),'policy':{label(m):[len(v),round(median(v),2)] for m,v in samples.items()},'rising':{}}
    for h,values in audit.items():
        between={m:v for m,v in values.items() if m not in quarterly}
        values={m:v for m,v in values.items() if m in quarterly}
        rising={label(m):[shifts[m],*aggregate(v)] for m,v in values.items() if shifts[m]>0}
        result['rising'][h]={'cuts':rising,'sum':aggregate([x for m,v in values.items() if shifts[m]>0 for x in v]),
                             'early':aggregate([x for m,v in values.items() if shifts[m]>0 and label(m)<'202000' for x in v]),
                             'recent':aggregate([x for m,v in values.items() if shifts[m]>0 and label(m)>='202000' for x in v]),
                             'monthly':aggregate([x for v in between.values() for x in v]),
                             'monthlyCuts':{label(m):[shifts[m],*aggregate(v)] for m,v in between.items()},
                             'all':aggregate([x for v in values.values() for x in v])}
        print(h,result['rising'][h]['sum'],result['rising'][h]['all'],len(rising))
    annual_review=result['rising'][12]
    annual_review['surge']=surge_review([x for rows in annual.values() for x in rows])
    by_shift=annual_review['byShift']={}
    for shift in sorted({shifts[m] for m in annual}):
        dates=sorted(m for m in annual if shifts[m]==shift)
        rows=[x for m in dates for x in annual[m]]
        errors=aggregate([x for m in dates for x in audit[12][m]])
        by_shift[str(round(shift*100))]=dict(months=[label(m) for m in dates],
                                            errors=errors,surge=surge_review(rows))
    print('areas',len(codes),'events',result['policy'])
    OUT.write_text(json.dumps(result,ensure_ascii=False,indent=1)+'\n','utf8')

if __name__=='__main__':build(*sys.argv[1:])
