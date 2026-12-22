'use strict';
const trip={clock:'08:00',version:0,hits:[]};
const packs=new Map(),clocks=new Map(),footParts=new Map(),graphs=new Map();
let network,footIndex;
const packQueue=[];
let loadingPacks=0;
function drainPacks(){
 while(loadingPacks<4&&packQueue.length){
   loadingPacks++;
   const job=packQueue.shift();
   job().finally(()=>{loadingPacks--;drainPacks()}).catch(()=>{})
 }
}
function loadPack(name){
 if(!packs.has(name)){
   const task=new Promise((resolve,reject)=>{
     const el=document.createElement('script');
     el.src=dataFile(name);el.onload=()=>{el.remove();resolve()};el.onerror=()=>{el.remove();reject(new Error(name))};
     packQueue.push(()=>{document.head.append(el);return task});
     queueMicrotask(drainPacks)
   }).catch(e=>{packs.delete(name);throw e});
   packs.set(name,task)
 }
 return packs.get(name)
}
function initFoot(b){footIndex=unpack(b)}
function initNetwork(b){
 network=unpack(b).then(net=>{
    if(net.routes.some(row=>row[1]!==1))throw Error('철도 자료 버전이 다릅니다.');
    net.lines=[];net.grid=new Map();
    net.routes.forEach(([n,k,ids],i)=>{for(const id of ids)(net.lines[id]??=new Set()).add(i)});
    net.stops=net.stops.map(([n,y,x,rail],id)=>{
        const s={id,n,pos:[y/100000,x/100000],rail:!!rail};
        if(net.lines[id]){
           const key=Math.floor(y/1000)*20000+Math.floor(x/1000);
           if(!net.grid.has(key))net.grid.set(key,[]);
           net.grid.get(key).push(s)
        }
        return s
    });
    return net
 })
}
async function loadNet(){await loadPack('network');return network=await network}
async function inflatePart(b){
 const compressed=Uint8Array.fromBase64?Uint8Array.fromBase64(b):Uint8Array.from(atob(b),c=>c.charCodeAt(0));
 return new Uint8Array(await new Response(new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
}
function footTile(k,b){footParts.set(k,inflatePart(b))}
function initClocks(k,b){clocks.set(k,inflatePart(b))}
async function tileGet(folder,key,name,cache){
 const path=folder+'/'+name;
 await loadPack(path);
 const bytes=await cache.get(key);
 if(!bytes)throw Error(path);
 if(cache===footParts&&cache.size>24){
   const k=cache.keys().next().value;
   if(k!==key){cache.delete(k);packs.delete('foot/'+(await footIndex).tiles[k])}
 }
 return bytes
}
function decoder(a,offset=0){
 let i=offset;
 function u(){
    let v=0,m=1,c;
    do{if(i>=a.length)throw Error('incomplete data');
        c=a[i++];v+=(c&127)*m;m*=128}while(c>=128);
    return v
 }
 return {u,s(){let x=u();return x%2?-(x+1)/2:x/2},more(){return i<a.length}}
}
function coordMeters(a,b){
 return Math.hypot((b[0]-a[0])*111195,(b[1]-a[1])*111195*Math.cos((a[0]+b[0])*Math.PI/360))
}
function closeStops(p,r){
 const sites=[],y=Math.floor(p[0]*100),x=Math.floor(p[1]*100),n=Math.ceil(r/840);
 for(let a=y-n;a<=y+n;a++)for(let b=x-n;b<=x+n;b++){
   const rows=network.grid.get(a*20000+b);
   if(rows)for(const s of rows){const d=coordMeters(s.pos,p);if(d<=r)sites.push({...s,d})}
 }
 return sites.sort((a,b)=>a.d-b.d)
}
async function graphAt(p,r=1550){
 const key=[...p,r].join(',');
 if(!graphs.has(key)){
   if(graphs.size>=3)graphs.delete(graphs.keys().next().value);
   graphs.set(key,buildGraph(p,r).catch(e=>{graphs.delete(key);throw e}))
 }
 return graphs.get(key)
}
async function buildGraph(p,r){
 await loadPack('footIndex');
 const index=await footIndex,requests=[];
 const ky=111195,kx=ky*Math.cos(p[0]*Math.PI/180);
 const dy=(r+400)/ky,dx=(r+400)/kx;
 for(let i=Math.floor(10*(p[0]-dy));i<=Math.floor(10*(p[0]+dy));i++)
 for(let j=Math.floor(10*(p[1]-dx));j<=Math.floor(10*(p[1]+dx));j++){
    const k=i+'-'+j;
    if(index.tiles[k])requests.push(tileGet('foot',k,index.tiles[k],footParts))
 }
 const nodes=new Map(),edges=[],grid=new Map();
 const cell=(x,y)=>Math.floor(x/100)*1000+Math.floor(y/100);
 for(const buf of await Promise.all(requests)){
   const rd=decoder(buf);
   while(rd.more()){
     const v=rd.u(),size=Math.floor(v/4),kind=v%4;
     let i=0,y=0,x=0,a=null;
     for(let j=0;j<size;j++){
       i+=rd.s();y+=rd.s();x+=rd.s();
       const xx=(x/1e6-p[1])*kx,yy=(y/1e6-p[0])*ky;
       if(xx*xx+yy*yy>(r+200)**2){a=null;continue}
       if(!nodes.has(i))nodes.set(i,{pos:[y/1e6,x/1e6],x:xx,y:yy,t:Infinity,m:Infinity,links:[]});
       const b=nodes.get(i);
       if(a&&a!==b){
         const m=Math.hypot(b.x-a.x,b.y-a.y),secs=m/(kind===2?.65:1.2);
         if(m){
           const e={a,b,m,secs,kind};
           edges.push(e);a.links.push(e);b.links.push(e);
           for(let u=Math.floor(Math.min(a.x,b.x)/100);u<=Math.floor(Math.max(a.x,b.x)/100);u++)
           for(let w=Math.floor(Math.min(a.y,b.y)/100);w<=Math.floor(Math.max(a.y,b.y)/100);w++){
             const q=u*1000+w;if(!grid.has(q))grid.set(q,[]);grid.get(q).push(e)
           }
         }
       }
       a=b
     }
   }
 }
 function snaps(x,y){
   const base=cell(x,y),list=[],seen=new Set();
   for(let i=-3;i<=3;i++)for(let j=-3;j<=3;j++){
    for(const e of grid.get(base+i*1000+j)||[]){
       if(seen.has(e))continue;seen.add(e);
       const {a,b,m}=e,vx=b.x-a.x,vy=b.y-a.y;
       const f=Math.max(0,Math.min(1,((x-a.x)*vx+(y-a.y)*vy)/(m*m)));
       const X=a.x+f*vx,Y=a.y+f*vy,d=Math.hypot(x-X,y-Y);
       if(d<=250)list.push({e,f,d,pos:[p[0]+Y/ky,p[1]+X/kx]})
    }
   }
   return list.sort((a,b)=>a.d-b.d)
 }
 function access(list,wide){
   if(!list.length)return [];
   const limit=wide?Math.min(230,Math.max(115,list[0].d+90)):Math.min(100,list[0].d+22);
   return list.filter(v=>v.d<=limit)
 }
 const starts=access(snaps(0,0),isComplex(p));
 if(!starts.length)return null;
 const heap=[];
 function add(v,t,m,prev,entry=prev?.entry){
   if(t>=v.t)return;
   v.t=t;v.m=m;v.prev=prev;v.entry=entry;
   let i=heap.length;
   while(i&&heap[(i-1)>>1].t>t){heap[i]=heap[(i-1)>>1];i=(i-1)>>1}
   heap[i]={v,t}
 }
 for(const start of starts){
   add(start.e.a,start.d/1.2+start.f*start.e.secs,start.d+start.f*start.e.m,null,start);
   add(start.e.b,start.d/1.2+(1-start.f)*start.e.secs,start.d+(1-start.f)*start.e.m,null,start)
 }
 while(heap.length){
   const {v,t}=heap[0],last=heap.pop();
   if(heap.length){
      let i=0;
      while(2*i+1<heap.length){
        let j=2*i+1;
        if(j+1<heap.length&&heap[j+1].t<heap[j].t)j++;
        if(heap[j].t>=last.t)break;
        heap[i]=heap[j];i=j
      }
      heap[i]=last
   }
   if(t!==v.t||v.m>r*2.3)continue;
   for(const e of v.links)add(e.a===v?e.b:e.a,t+e.secs,v.m+e.m,v)
 }
 function route(to,wide=false){
   if(coordMeters(p,to)>r)return null;
   const ends=access(snaps((to[1]-p[1])*kx,(to[0]-p[0])*ky),wide);
   let best;
   function choose(t,m,start,s,v){
     if(t<(best?.t??Infinity))best={t,m,start,s,v}
   }
   for(const s of ends){
     const {a,b,m,secs}=s.e;
     for(const v of [a,b]){
       const f=v===a?s.f:1-s.f;
       choose(v.t+secs*f+s.d/1.2,v.m+m*f+s.d,v.entry,s,v)
     }
     for(const start of starts)if(start.e===s.e){
       const f=Math.abs(start.f-s.f);
       choose(f*secs+(start.d+s.d)/1.2,f*m+start.d+s.d,start,s)
     }
   }
   if(!best)return null;
   const {m,t,start,s}=best,path=[s.pos];
   for(let v=best.v;v;v=v.prev)path.push(v.pos);
   path.push(start.pos);
   const direct=coordMeters(p,to);
   if(direct<8)return {m:Math.round(direct),time:Math.ceil(direct/1.2),from:p,to,path:[p,p],link:Math.round(direct)};
   return {m:Math.round(m),time:Math.ceil(t),from:p,to,path:path.reverse(),link:Math.round(s.d+start.d)}
 }
 return {edges,route,connector:starts[0].d}
}
let aptPositions;
function isComplex(p){
 aptPositions??=new Set(all.filter(a=>a[9]===1).map(a=>a[7]+','+a[8]));
 return aptPositions.has(p.join(','))||chosen.manual&&here().join(',')===p.join(',')
}
