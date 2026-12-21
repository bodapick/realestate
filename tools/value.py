"""Build local peer sets and a retrospective six-month screen check."""
import math,sys
from statistics import median
from collections import defaultdict
from current import read,write
def run():
    d=read('catalog');names=d['names'];months={int(m):i+1 for i,m in enumerate(d['months'])}
    def distance(a,b):
        return round(math.hypot((a[7]-b[7])*111200,(a[8]-b[8])*111200*math.cos(math.radians(a[7]))))
    cells=defaultdict(list)
    for i,a in enumerate(names):
        if a[9]==1 and a[6]:cells[int(a[7]*20),int(a[8]*16)].append(i)
    def neighbors(i):
        a=names[i];y,x=int(a[7]*20),int(a[8]*16)
        for v in [-1,0,1]:
            for w in [-1,0,1]:
                for j in cells.get((y+v,x+w),[]):
                    b=names[j];dy=abs(b[6]-a[6])
                    if i==j or dy>8 or a[0]!=b[0]:continue
                    m=distance(a,b)
                    if 60<=m<=4000:yield (m+dy*230,j,m)
    near={i:sorted(neighbors(i)) for ids in cells.values() for i in ids}
    groups=defaultdict(list);fast=[];last=None
    for i,a in enumerate(names):
        if last!=a[0]:last=a[0];shard=read(last)
        raw=shard[a[1]][0]
        for day,area,p,fl,direct in raw:
            if not direct and fl>=3:groups[i,int(area),((months[day//100]-1)//6)+1].append((day,p/area,fl,area,p))
        for b in {int(r[1]) for r in raw if months[r[0]//100]>30}:
            vals=groups.get((i,b,6),[])
            if not vals:continue
            day,unit,fl,ar,price=vals[0]
            older=[x[1] for x in vals if x[0]<day]
            if len(older)<5 or day//100<int(d['months'][-2]):continue
            mid=median(older)
            if unit<=mid*.95:fast.append([i,b,day,fl,ar,price,round(mid*ar),len(older)])
    table={k:[len(rows),round(median(v[1] for v in rows),3),round(median(v[2] for v in rows),1)] for k,rows in groups.items() if len(rows)>=3 and len(set(v[0] for v in rows))>=2}
    peers={};cases=[];n=0;strong=0
    def compare(i,b,c,own):
        picks=[]
        for _,j,m in near.get(i,[]):
            ref=table.get((j,b,c))
            if not ref or abs(own[2]-ref[2])>10:continue
            picks.append([j,m,*ref])
            if len(picks)>=8:break
        if len(picks)<3:return
        prices=sorted(q[3] for q in picks);basis=median(prices)
        # Compare each apartment's past premium to the same peers.
        prior=table.get((i,b,c-1))
        old=[table[j,b,c-1][1] for j,*_ in picks if (j,b,c-1) in table]
        past=prior[1]/median(old) if prior and len(old)==len(picks) else None
        mad=median(abs(p-basis) for p in prices)/basis
        adj=(1+past)/2 if past else 1
        diff=own[1]/(basis*adj)-1
        stable=bool(past and mad<.15 and len(picks)>=4 and own[0]>=5)
        return [own,round(basis,3),None if not past else round(10000*(past-1)),round(10000*mad),round(10000*diff),stable,picks]
    for (i,b,c),own in table.items():
        if c<2 or i not in near:continue
        comp=compare(i,b,c,own)
        if not comp:continue
        if c==6:
            peers.setdefault(i,{})[b]=comp;n+=1;strong+=int(comp[5])
        elif comp[5] and comp[4]<=-500:
            following=table.get((i,b,c+1))
            gains=[table[j,b,c+1][1]/pr-1 for j,_,_,pr,_ in comp[-1] if (j,b,c+1) in table]
            cases.append(following[1]/own[1]-1-median(gains) if following and len(gains)>=3 else None)
    observed=[x for x in cases if x is not None]
    check=[len(cases),len(observed),sum(x>0 for x in observed),round(median(observed)*100,2) if observed else None]
    print('Peer bands',n,'robust',strong,'fast',len(fast),'6mo check',check,flush=True)
    write('peers','initPeers',dict(peers=peers,fast=fast,check=check,end=d['months'][-1],count=n,strong=strong))
if __name__=='__main__':run()
