"""Compress storefront records into a spatial grid. Fetch only on commercial map activation."""
import csv,io,zipfile,sys
from collections import Counter,defaultdict
from current import write
def run(source):
    cells=defaultdict(list)
    allowed=['cf','cv','mt','ph','cl','hp','ac']
    counts=Counter()
    def emit(code,name,y,x):
        if code not in allowed or not name.strip() or '*' in name:return
        try:y=round(float(y)*100000);x=round(float(x)*100000)
        except (TypeError,ValueError):return
        if not (3300000<y<3900000 and 12400000<x<13200000):return
        cells[f'{y//2000}/{x//2000}'].append([y%2000,x%2000,allowed.index(code),name.strip()[:70]])
        counts[code]+=1
    with zipfile.ZipFile(source) as z:
        def rows(file):
            with z.open(z.namelist()[0]+'input/store/'+file+'.csv') as f:
                lines=csv.reader(io.TextIOWrapper(f,encoding='utf-8-sig'))
                next(lines)
                yield from lines
        for r in rows('poi'):emit(*r[:4])
        for r in rows('academy'):emit('ac',r[0],r[6],r[7])
    assert min(counts[k] for k in allowed)>500
    for cell in cells.values():cell.sort()
    write('stores','loadStores',dict(cells=cells,count=sum(counts.values())))
    print('Stores',counts)
if __name__=='__main__':run(sys.argv[1])
