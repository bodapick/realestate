"""Location grade shared by the national review and the search index."""
import math

def clamp(x):return max(0,min(100,x))
def distance(p,q):
    a,b,c,d=map(math.radians,[*p,*q])
    z=math.sin((a-c)/2)**2+math.cos(a)*math.cos(c)*math.sin((b-d)/2)**2
    return math.floor(.5+12742000*math.atan2(math.sqrt(z),math.sqrt(1-z)))

def grade(a,atlas,near):
    item=atlas['facts'].get(a[2])
    if not item or a[9]!=1 or not near:return
    ids,bus,shops=item
    schools=[distance(a[7:9],atlas['primary'][key][1:3]) for key in ids if key in atlas['primary']]
    if not schools or not (near[0] or bus):return
    def prox(m,k):return 0 if m is None else clamp(110-m/k*100)
    def shop(*ks):return sum(prox(shops[k],1000) for k in ks)/len(ks)
    items=[(.65*prox(near[0][0] if near[0] else None,1800)+.35*prox(bus[0] if bus else None,750),25),
           (.8*prox(min(schools),1600)+.2*shop(6,14),20),(shop(1,2,7,0,8,12),20),(shop(3,4,5),10)]
    if near[2]:items.append((prox(near[2][0],1300),10))
    r=atlas['residential'].get(a[2])
    if r and r[0] and r[1]:items.append((clamp(100*r[1]/r[0]/1.5),5))
    return math.floor(.5+sum(x*w for x,w in items)/sum(w for _,w in items))
