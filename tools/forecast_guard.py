"""Replay a conservative alternative using only outcomes matured by each origin.
Optional local research, never performed by a visitor or the daily job.
"""
from collections import defaultdict
from statistics import median
from math import expm1,log
from current import read
from insights import trend, model

def replay():
    d=read('catalog');s=read('stats')
    months={m:i+1 for i,m in enumerate(d['months'])}
    homes=defaultdict(list)
    for i,a in enumerate(d['names']):homes[a[0]].append((i,a[1]))
    assessed=defaultdict(list);covered=0;count=0
    for k,units in homes.items():
        data=read(k);series=defaultdict(list)
        for i,j in units:
            for day,area,p,f,*_ in data[j][0]:
                series[i,int(area)].append((months[str(day//100)],p,f))
        groups=[(i,b,seq) for (i,b),seq in series.items() if len(seq)>=3]
        history={}
        for month,*inputs in s['audit'][k]['history']:
            cut=months[month]
            if cut+12>len(months):continue
            past=[v for start,obs in history.items() if start+12<=cut for v in obs]
            # A city's prior error must be based on at least 50 completed forecasts.
            guard=len(past)>=50 and median(r[0] for r in past)>=median(r[1] for r in past)
            signals,_,_=trend(groups,cut)
            history[cut]=[]
            for i,b,base,x,n,logs,_ in model(signals,*inputs):
                obs=[p for m,p,_ in series[i,b] if cut+6<m<=cut+12]
                if len(obs)<3:continue
                actual=log(median(obs)/base)
                err=lambda q:100*abs(expm1(q-actual))
                full,flat,half=err(logs[1]),err(0),err(logs[1]/2)
                history[cut].append((full,flat));count+=1
                if guard:assessed[month].append((full,half,flat))
        covered+=sum(map(len,history.values()))
    assert count==covered==s['eval']['12']['comparison'][0]
    batches=[(m,a) for m,a in sorted(assessed.items())]
    for month,rows in batches+[('pooled',[r for _,group in batches for r in group])]:
        print(month,len(rows),'full / half / flat',*(round(median(seq),4) for seq in zip(*rows)))
if __name__=='__main__':replay()
