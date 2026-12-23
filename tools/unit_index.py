"""Compile ApplyHome public files 15101046 / 15101047. Never equate net pyeong with gross."""
from collections import defaultdict
from statistics import median
from pathlib import Path
import csv,json,re,sys
from current import read,clean

# Unit schedules checked separately for buildings older than the archive.
# https://docs.aptgin.com/home/popup/pp_danji/apt/am10735em0 and am51633em8487
KNOWN={'41590-47':[[51.86,66.909],[59.56,76.843],[59.57,76.856]],
       '41590-2063':[[59.89,79.918],[75.94,100.008],[75.99,100.109],[84.98,110.689],
                     [84.96,111.485],[84.97,111.827],[105.99,136.85],[134.66,178.122]]}
def source(path):
    with open(path,encoding='cp949',newline='') as f:yield from csv.DictReader(f)
def generate(homes,plans):
    d=read('catalog')
    names=defaultdict(list)
    for a in d['names']:
        names[clean(a[3])].append(a)
    groups=defaultdict(list);codes={};values=defaultdict(set)
    for h in source(homes):
        title=clean(h['주택명'].split('(')[0])
        if len(title)<5:continue
        candidates=[]
        for a in names[title]:
            city=d['places'][a[0]][1].split()[0]
            if city in h['공급위치'] and a[4] in h['공급위치'] and a[6] and abs(int(h['모집공고일'][:4])-a[6])<=5:
                candidates.append(a[2])
        if len(candidates)==1:codes[h['주택관리번호'],h['공고번호']]=candidates[0]
    for row in source(plans):
        m=re.match(r'\s*(\d+(?:\.\d+)?)',row['주택형'])
        if not m:continue
        try:n,g=float(m[1]),float(row['주택공급면적'])
        except ValueError:continue
        if not 10<=n<=300 or not 1.05<g/n<1.85:continue
        groups[int(n)//5].append(g/n)
        code=codes.get((row['주택관리번호'],row['공고번호']))
        if code:values[code].add((n,g))
    ratio={k:round(median(v),4) for k,v in sorted(groups.items()) if len(v)>=30}
    specific={k:sorted(v) for k,v in values.items()}
    specific.update(KNOWN)
    print('Plans',sum(map(len,groups.values())),'buildings',len(specific),'ranges',len(ratio))
    blob=json.dumps([ratio,specific],separators=(',',':'),sort_keys=True)
    (Path(__file__).parents[1]/'site'/'unit-data.js').write_text('const [unitRatios,unitPlans]='+blob+';\n','utf8')
if __name__=='__main__':generate(*sys.argv[1:])
