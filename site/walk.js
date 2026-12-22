'use strict';
// Decorative road/rail overlays are from vector tiles. Walking uses the OSM node graph.
function walkPanel(){
 const p=reach.p,w=p.walk;
 if(!p.rows)return '';
 const n=Math.min(reach.rad,1000);
 if(!w||w.n!==n)return '<div class="rFlex">'+button('walk','보행로 · 철길 · 간선도로 살펴보기')+'</div>';
 if(w.busy)return '<p class="rSmall">주변 도로 연결을 읽고 있습니다…</p>';
 if(w.error)return '<p class="rSmall">도로 자료를 가져올 수 없습니다. '+button('walk','닫기')+'</p>';
 return '<div class="rNote">'+kv('보행로 추정 · '+distanceLabel(n),button('walk','표시 끄기'))+'<p>'+(w.lines.length?'초록 · '+distanceLabel(n)+'까지 연결된 보행로 · 도보 거리 이내 상가 기록 '+w.near+'건':'연결 지점을 찾지 못했습니다.')+'<br>주황 · 간선도로 '+w.major+'　보라 · 철길 '+w.rail+'</p><p>반경 중 최대 1km 원 기준 · OSM 도로의 연결 꼭짓점과 시작점까지 직선거리로 추정합니다. 횡단보도·출입구·통행 제한 및 지하 구간은 누락될 수 있습니다. 길 안내나 소음 평가에는 사용할 수 없습니다.</p></div>'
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
  for(let x=lo.x;x<=hi.x;x++)for(let y=lo.y;y<=hi.y;y++)parts.push(map.localRoads(x,y).then(layer=>[x,y,layer]).catch(()=>[x,y,null]));
  const majorLines=[],railLines=[];
  let major=Infinity,rail=Infinity;
  const origin=map.project(p.pos,14);
  const perPixel=40075016.7*Math.cos(p.pos[0]*Math.PI/180)/4194304;
  for(const [x,y,layer] of await Promise.all(parts)){
    if(!layer)continue;
    for(let i=0;i<layer.length;i++){
      const f=layer.feature(i),tags=f.properties,k=tags.class;
      if(f.type!==2)continue;
      const track=k==='rail',road=['trunk','motorway','primary'].includes(k);
      if(!track&&!road)continue;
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
        }
      }
    }
  }
  const g=await graphAt(p.pos);
  const lines=g?g.edges.filter(e=>Math.min(e.a.m,e.b.m)+e.m<=n).map(e=>[e.a.pos,e.b.pos]):[];
  const near=g?p.rows.filter(o=>o.d<=n&&g.route(o.pos)?.m<=n).length:0;
  const display=m=>Number.isFinite(m)?'약 '+distanceLabel(m):'미확인';
  Object.assign(w,{lines,majorLines,railLines,near,major:display(major),rail:display(rail)})
 }catch{w.error=true}
 w.busy=false;
 if(reach.p===p&&p.walk===w&&reach.tab==='services')renderScope()
}
