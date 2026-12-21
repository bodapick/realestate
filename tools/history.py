"""Compare actual quarterly SEMAS observations by outlet number, preserving moves and category changes."""
from shops import category
from current import write
import csv,sys,io,zipfile,re
from collections import defaultdict
def entries(src):
    with zipfile.ZipFile(src) as z:
        for name in z.namelist():
            if not name.endswith('.csv'):continue
            with z.open(name) as raw:
                rows=csv.reader(io.TextIOWrapper(raw,encoding='utf-8-sig'))
                fields=next(rows)
                assert fields[0]=='상가업소번호'
                for r in rows:
                    if not r or not r[1] or '*' in r[1]:continue
                    k=category(r[4].strip(),r[6].strip(),r[8].strip())
                    if k is None:continue
                    try:y,x=round(float(r[-1])*100000),round(float(r[-2])*100000)
                    except ValueError:continue
                    if 3300000<y<3900000 and 12400000<x<13200000:
                        yield r[0],(y,x,k)
def run(old,new):
    def period(p):
        with zipfile.ZipFile(p) as z:return next(re.search(r'(20\d{4})\.csv$',n)[1] for n in z.namelist() if n.endswith('.csv'))
    before,after=period(old),period(new)
    assert before<after
    events=defaultdict(list)
    def add(v,delta):
        y,x,k=v
        events[f'{y//2000}/{x//2000}'].append([y%2000,x%2000,k,delta])
    prev=dict(entries(old))
    print('Before',before,len(prev),flush=True)
    for key,row in entries(new):
        old=prev.pop(key,None)
        if old!=row:
            if old:add(old,-1)
            add(row,1)
    for row in prev.values():add(row,-1)
    for v in events.values():v.sort()
    write('history','initHistory',dict(before=before,after=after,events=events))
    print('After',after,sum(map(len,events.values())),flush=True)
if __name__=='__main__':run(*sys.argv[1:])
