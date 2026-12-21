'use strict';
// Vector tiles are simplified cartography. This graph is for visual context only.
function walkPanel(){
 const p=reach.p,w=p.walk;
 if(!p.rows)return '';
 const n=Math.min(reach.rad,1000);
 if(!w||w.n!==n)return '<div class="rFlex">'+button('walk','보행로 · 철길 · 간선도로 살펴보기')+'</div>';
 if(w.busy)return '<p class="rSmall">주변 도로 연결을 읽고 있습니다…</p>';
 if(w.error)return '<p class="rSmall">도로 자료를 가져올 수 없습니다. '+button('walk','닫기')+'</p>';
 return '<div class="rNote">'+kv('보행로 추정 · '+distanceLabel(n),button('walk','표시 끄기'))+'<p>'+(w.lines.length?'초록 · '+distanceLabel(w.connector)+' 거리의 길부터 연결된 보행로와 주변 35m 이내 상가 기록 '+w.near+'건':'100m 내 연결 지점을 찾지 못했습니다.')+'<br>주황 · 간선도로 '+w.major+'　보라 · 철길 '+w.rail+'</p><p>반경 중 최대 1km 원 기준 · OSM 도로의 연결 꼭짓점과 시작점까지 직선거리로 추정합니다. 횡단보도·출입구·통행 제한 및 지하 구간은 누락될 수 있습니다. 길 안내나 소음 평가에는 사용할 수 없습니다.</p></div>'
}
function drawRoads(group){
 const w=reach.p.walk;
 if(!w||w.busy||w.error||w.n!==Math.min(reach.rad,1000))return;
 for(const [lines,color] of [[w.majorLines,'#df7f23'],[w.railLines,'#7d46b9'],[w.lines,'#007665']]){
  if(lines.length)L.polyline(lines,{color,weight:4,opacity:.78,interactive:false}).addTo(group)
 }
}
async function inspectRoads(){
 const p=reach.p,n=Math.min(reach.rad,1000);
 if(p.walk?.n===n){p.walk=null;return renderScope()}
 const w=p.walk={n,busy:true};
 renderScope();
 try{
  const b=L.latLng(p.pos).toBounds(n*2+240),lo=map.project(b.getNorthWest(),14).divideBy(256).floor(),hi=map.project(b.getSouthEast(),14).divideBy(256).floor();
  const parts=[];
  for(let x=lo.x;x<=hi.x;x++)for(let y=lo.y;y<=hi.y;y++)parts.push(map.localRoads(x,y).then(layer=>[x,y,layer]));
  const nodes=new Map(),lines=[],majorLines=[],railLines=[];
  let major=Infinity,rail=Infinity,seed=null;
  const origin=map.project(p.pos,14);
  const perPixel=40075016.7*Math.cos(p.pos[0]*Math.PI/180)/4194304;
  for(const [x,y,layer] of await Promise.all(parts)){
    if(!layer)continue;
    for(let i=0;i<layer.length;i++){
      const f=layer.feature(i),tags=f.properties,k=tags.class;
      if(f.type!==2)continue;
      const track=k==='rail',road=['trunk','motorway','primary'].includes(k);
      if(!track&&!road&&(!['service','minor','residential','path','pedestrian','living_street'].includes(k)||['no','private'].includes(tags.access)||tags.foot==='no'||tags.subclass==='cycleway'))continue;
      for(const path of f.loadGeometry()){
        let prev=null;
        for(const t of path){
          const px=L.point((x+t.x/f.extent)*256,(y+t.y/f.extent)*256),dist=px.distanceTo(origin)*perPixel;
          const ll=map.unproject(px,14),pos=[ll.lat,ll.lng];
          if(track||road){
            if(prev){
              const m=L.LineUtil.pointToSegmentDistance(origin,prev.px,px)*perPixel;
              if(m<=n){
                if(track)rail=Math.min(rail,m);else major=Math.min(major,m);
                (track?railLines:majorLines).push([prev.pos,pos])
              }
            }
            prev={px,pos};continue
          }
          if(dist>n+110){prev=null;continue}
          const key=[px.x,px.y,tags.brunnel||'',tags.layer||0].join('/');
          if(!nodes.has(key))nodes.set(key,{pos,px,dist,links:[],d:Infinity});
          const v=nodes.get(key);

          if(prev&&v!==prev){
            const len=prev.px.distanceTo(px)*perPixel;
            prev.links.push([v,len]);v.links.push([prev,len])
          }
          prev=v
        }
      }
    }
  }
  let near=0;
  // Isolated fragments (e.g. a station platform) cannot support an area estimate.
  const seen=new Set();
  seed=null;
  for(const candidate of [...nodes.values()].filter(v=>v.dist<=100).sort((a,b)=>a.dist-b.dist)){
    if(seen.has(candidate))continue;
    const branch=[candidate];seen.add(candidate);
    let length=0;
    for(let i=0;i<branch.length&&length<100;i++)for(const [v,m] of branch[i].links)if(!seen.has(v)){
      branch.push(v);seen.add(v);length+=m
    }
    if(length>=100&&branch.length>=3){seed=candidate;break}
  }
  if(seed){
    const queue=[seed];seed.d=seed.dist;
    for(let i=0;i<queue.length;i++){
      const u=queue[i];
      for(const [v,len] of u.links){
        if(u.d+len>n||v.d<=u.d+len)continue;
        v.d=u.d+len;queue.push(v)
      }
    }
    const grid=new Map();
    for(const u of nodes.values())if(u.d<=n)for(const [v,len] of u.links){
      if(v.d>n||v.d<u.d||u.d+len>n)continue;
      lines.push([u.pos,v.pos]);
      const a=u.px.multiplyBy(perPixel/35),b=v.px.multiplyBy(perPixel/35);
      for(let x=Math.floor(Math.min(a.x,b.x))-1;x<=Math.floor(Math.max(a.x,b.x))+1;x++)
      for(let y=Math.floor(Math.min(a.y,b.y))-1;y<=Math.floor(Math.max(a.y,b.y))+1;y++){
        const key=x+'/'+y;
        if(!grid.has(key))grid.set(key,[]);
        grid.get(key).push([a,b])
      }
    }
    for(const o of p.rows)if(o.d<=n){
      const pt=map.project(o.pos,14).multiplyBy(perPixel/35);
      if(grid.get(Math.floor(pt.x)+'/'+Math.floor(pt.y))?.some(([a,b])=>L.LineUtil.pointToSegmentDistance(pt,a,b)<=1))near++
    }
  }
  const display=m=>Number.isFinite(m)?'약 '+distanceLabel(m):'미확인';
  Object.assign(w,{connector:seed?.dist,lines,majorLines,railLines,near,major:display(major),rail:display(rail)})
 }catch{w.error=true}
 w.busy=false;
 if(reach.p===p&&p.walk===w&&reach.tab==='services')renderScope()
}
