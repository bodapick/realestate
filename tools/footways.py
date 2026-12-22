"""Compile tiles for local pedestrian graph searches from the OSM Korea extract (ODbL).
Nodes retain OSM ids so roads which cross at different levels do not gain a junction.
"""
import osmium,collections,sys,re,gzip,json,base64,hashlib
from current import DATA,write
def put(a,n):
    assert n>=0
    while n>=128:a.append(128+n%128);n>>=7
    a.append(n)
def diff(a,n):put(a,n*2 if n>=0 else -n*2-1)
class Ways(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.out=collections.defaultdict(bytearray)
        self.labels=[]
        self.edges=0
        self.ways=0
    def way(self,w):
        t=w.tags
        kind=t.get('highway')
        if not kind and not t.get('building') and not t.get('landuse'):return
        if len(w.nodes)<2:return
        if not kind:
            if t.get('name') and (t.get('building') in ('apartments','residential','yes') or t.get('landuse')=='residential'):
                v=[(n.lat,n.lon) for n in w.nodes if n.location.valid()]
                if v:self.labels.append([t.get('name'),round(sum(y for y,x in v)/len(v),6),round(sum(x for y,x in v)/len(v),6)])
            return
        if t.get('access') in ('no','private','military','customers') or t.get('foot') in ('no','private') or t.get('motorroad')=='yes':return
        if kind not in ('footway','pedestrian','path','steps','living_street','residential','service','unclassified','tertiary','tertiary_link','track'):
            if kind not in ('primary','secondary','primary_link','secondary_link','cycleway') or not(t.get('foot') in ('yes','designated') or t.get('sidewalk') in ('both','left','right','yes')):return
        mode=2 if kind=='steps' else 1 if kind in ('footway','pedestrian','path') else 3 if kind=='track' else 0
        prev=None;cell=None;run=[]
        for node in w.nodes:
            if not node.location.valid():
                if run:self.emit(cell,run,mode)
                run=[];prev=cell=None;continue
            v=(node.ref,round(node.lat*1000000),round(node.lon*1000000))
            if prev and prev[0]!=v[0]:
                dest=((v[1]+prev[1])//200000,(v[2]+prev[2])//200000)
                if dest!=cell:
                    if run:self.emit(cell,run,mode)
                    cell=dest;run=[prev]
                run.append(v);self.edges+=1
            prev=v
        if run:self.emit(cell,run,mode)
        self.ways+=1
    def emit(self,cell,run,mode):
        buf=self.out[cell]
        put(buf,4*len(run)+mode)
        i=y=x=0
        for node,lat,lon in run:
            diff(buf,node-i);diff(buf,lat-y);diff(buf,lon-x)
            i,y,x=node,lat,lon
def run(src,stamp):
    h=Ways()
    h.apply_file(src,locations=True,idx='flex_mem')
    print('OSM',h.edges,h.ways,len(h.out),len(h.labels),flush=True)
    assert h.edges>1000000
    root=DATA/'foot';root.mkdir(exist_ok=True)
    total=0;idx={}
    for (y,x),buf in h.out.items():
        raw=gzip.compress(buf,compresslevel=4,mtime=0)
        key=str(y)+'-'+str(x)
        fname=key+'-'+hashlib.sha256(raw).hexdigest()[:12]
        js="footTile('"+key+"','"+base64.b64encode(raw).decode()+"');\n"
        (root/(fname+'.js')).write_text(js,encoding='utf8')
        idx[key]=fname
        total+=len(js)
    write('footIndex','initFoot',dict(tiles=idx,period=stamp,edges=h.edges))
    print('graph bytes',total,flush=True)
    with gzip.open('osm-labels.json.gz','wt',encoding='utf-8') as f:json.dump(h.labels,f,ensure_ascii=False)
if __name__=='__main__':run(sys.argv[1],sys.argv[2])
